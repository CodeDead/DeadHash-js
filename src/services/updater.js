import { FALLBACK_APP_VERSION } from '../constants/version.js';
import { getAppVersion, getPlatformArch, getPlatformName } from './tauri.js';

const VERSION_URL = 'https://api.codedead.com/api/v1/version/83063da3-fd18-4cdb-8165-71ec4e027e05';
const UPDATE_TIMEOUT_MS = 10_000;

const ARCH_ALIASES = {
  x86_64: 'x64',
  x64: 'x64',
  amd64: 'x64',
  aarch64: 'aarch64',
  arm64: 'aarch64',
  x86: 'x86',
  i386: 'x86',
  i686: 'x86',
  ia32: 'x86',
  arm: 'arm',
  armv7: 'arm',
  armhf: 'arm',
};

export const normalizeArch = (value) => {
  const key = String(value ?? '')
    .trim()
    .toLowerCase();
  return ARCH_ALIASES[key] ?? key;
};

const parseVersion = (version) => {
  const cleaned = String(version ?? '')
    .trim()
    .replace(/^v/i, '')
    .split('+', 1)[0];
  const dashIndex = cleaned.indexOf('-');
  const core = dashIndex === -1 ? cleaned : cleaned.slice(0, dashIndex);
  const prerelease = dashIndex === -1 ? null : cleaned.slice(dashIndex + 1);
  const parts = core.split('.').map((part) => parseInt(part, 10) || 0);
  return { parts, prerelease };
};

const comparePrerelease = (currPre, nextPre) => {
  if (currPre === nextPre) return 0;
  if (!currPre) return -1;
  if (!nextPre) return 1;

  const currIds = currPre.split('.');
  const nextIds = nextPre.split('.');
  const length = Math.max(currIds.length, nextIds.length);

  for (let i = 0; i < length; i += 1) {
    const a = currIds[i];
    const b = nextIds[i];
    if (a === undefined) return 1;
    if (b === undefined) return -1;
    if (a === b) continue;

    const aNum = /^\d+$/.test(a);
    const bNum = /^\d+$/.test(b);
    if (aNum && bNum) return Number(b) - Number(a);
    if (aNum) return 1;
    if (bNum) return -1;
    return b > a ? 1 : -1;
  }

  return 0;
};

export const isNewerVersion = (current, remote) => {
  const curr = parseVersion(current);
  const next = parseVersion(remote);
  const length = Math.max(curr.parts.length, next.parts.length);

  for (let i = 0; i < length; i += 1) {
    const a = curr.parts[i] ?? 0;
    const b = next.parts[i] ?? 0;
    if (b !== a) return b > a;
  }

  return comparePrerelease(curr.prerelease, next.prerelease) > 0;
};

const hasValidUrls = (entry) =>
  Boolean(sanitizeHttpUrl(entry?.downloadUrl) || sanitizeHttpUrl(entry?.infoUrl));

const pickPreferredEntry = (entries) => {
  const validEntries = entries.filter(hasValidUrls);
  const pool = validEntries.length > 0 ? validEntries : entries;
  return pool.find((entry) => !entry.portable) ?? pool[0] ?? null;
};

export const findMatchingPlatform = (platforms, platformName, platformArch) => {
  if (!Array.isArray(platforms)) return null;

  const targetName = String(platformName ?? '')
    .trim()
    .toLowerCase();
  const targetArch = normalizeArch(platformArch);

  const exactMatches = platforms.filter(
    (entry) =>
      String(entry?.name ?? '')
        .trim()
        .toLowerCase() === targetName && normalizeArch(entry?.arch) === targetArch,
  );
  const exactPreferred = pickPreferredEntry(exactMatches);
  if (exactPreferred && hasValidUrls(exactPreferred)) return exactPreferred;

  const universalMatches = platforms.filter((entry) => {
    const name = String(entry?.name ?? '')
      .trim()
      .toLowerCase();
    const arch = String(entry?.arch ?? '')
      .trim()
      .toLowerCase();
    return name === targetName && (arch === 'universal' || arch === '*');
  });
  const universalPreferred = pickPreferredEntry(universalMatches);
  if (universalPreferred && hasValidUrls(universalPreferred)) return universalPreferred;

  return exactPreferred ?? universalPreferred ?? null;
};

const safeRead = (fn) => {
  try {
    return fn();
  } catch {
    return '';
  }
};

export const sanitizeHttpUrl = (value) => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
};

const createRequestSignal = (externalSignal) => {
  if (
    typeof AbortSignal !== 'undefined' &&
    typeof AbortSignal.timeout === 'function' &&
    (!externalSignal || typeof AbortSignal.any === 'function')
  ) {
    const timeoutSignal = AbortSignal.timeout(UPDATE_TIMEOUT_MS);
    const signal = externalSignal
      ? AbortSignal.any([externalSignal, timeoutSignal])
      : timeoutSignal;
    return { signal, cleanup: () => {} };
  }

  if (typeof AbortController === 'undefined') {
    return { signal: externalSignal, cleanup: () => {} };
  }

  const controller = new AbortController();
  const onExternalAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
      return { signal: controller.signal, cleanup: () => {} };
    }
    externalSignal.addEventListener('abort', onExternalAbort, { once: true });
  }

  const timerId = setTimeout(() => {
    controller.abort(new DOMException('The operation timed out.', 'TimeoutError'));
  }, UPDATE_TIMEOUT_MS);

  const cleanup = () => {
    clearTimeout(timerId);
    externalSignal?.removeEventListener('abort', onExternalAbort);
  };

  return { signal: controller.signal, cleanup };
};

export const shouldCheckForUpdates = ({ autoUpdate, isFlatpak, isFlatpakResolved }) =>
  Boolean(autoUpdate && isFlatpakResolved && !isFlatpak);

export const checkForAppUpdates = async ({
  getVersion = getAppVersion,
  getPlatform = getPlatformName,
  getArch = getPlatformArch,
  fetchImpl = fetch,
  signal: externalSignal,
} = {}) => {
  const { signal, cleanup } = createRequestSignal(externalSignal);

  try {
    const [currentVersion, response] = await Promise.all([
      Promise.resolve()
        .then(() => getVersion())
        .catch(() => FALLBACK_APP_VERSION),
      fetchImpl(VERSION_URL, signal ? { signal } : undefined),
    ]);

    if (!response.ok) {
      throw new Error(response.statusText || `HTTP ${response.status}`);
    }

    const data = await response.json();
    const remoteVersion = String(data?.semver ?? '').trim();

    if (!remoteVersion || !isNewerVersion(currentVersion, remoteVersion)) {
      return {
        updateAvailable: false,
        platformSupported: true,
        downloadUrl: null,
        infoUrl: null,
        version: remoteVersion || currentVersion,
      };
    }

    const platformName = safeRead(getPlatform);
    const platformArch = safeRead(getArch);
    const platformInfo = findMatchingPlatform(data?.platforms, platformName, platformArch);

    if (!platformInfo) {
      return {
        updateAvailable: false,
        platformSupported: false,
        downloadUrl: null,
        infoUrl: null,
        version: remoteVersion,
      };
    }

    const downloadUrl = sanitizeHttpUrl(platformInfo.downloadUrl);
    const infoUrl = sanitizeHttpUrl(platformInfo.infoUrl);

    if (!downloadUrl && !infoUrl) {
      return {
        updateAvailable: false,
        platformSupported: false,
        downloadUrl: null,
        infoUrl: null,
        version: remoteVersion,
      };
    }

    return {
      updateAvailable: true,
      platformSupported: true,
      downloadUrl,
      infoUrl,
      version: remoteVersion,
    };
  } finally {
    cleanup();
  }
};
