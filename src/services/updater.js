import { getAppVersion, getPlatformName } from './tauri';

const VERSION_URL = 'https://codedead.com/Software/DeadHash/version.json';
const FALLBACK_VERSION = '2.2.3';

const parseVersion = (version) => {
  const [core, prerelease = null] = String(version).split('-', 2);
  const parts = core.split('.').map((part) => parseInt(part, 10) || 0);
  return { parts, prerelease };
};

const isNewerVersion = (current, remote) => {
  const curr = parseVersion(current);
  const next = parseVersion(remote);
  const length = Math.max(curr.parts.length, next.parts.length);

  for (let i = 0; i < length; i += 1) {
    const a = curr.parts[i] ?? 0;
    const b = next.parts[i] ?? 0;
    if (b !== a) return b > a;
  }

  return Boolean(curr.prerelease) && !next.prerelease;
};

export const checkForAppUpdates = async () => {
  const [currentVersion, response] = await Promise.all([
    getAppVersion().catch(() => FALLBACK_VERSION),
    fetch(VERSION_URL),
  ]);

  if (!response.ok) {
    throw new Error(response.statusText || `HTTP ${response.status}`);
  }

  const data = await response.json();
  const platformInfo = data.platforms?.[getPlatformName()];

  if (!platformInfo) {
    return {
      updateAvailable: false,
      updateUrl: null,
      infoUrl: null,
      version: currentVersion,
    };
  }

  const { majorVersion, minorVersion, buildVersion, revisionVersion } = platformInfo.version;
  const remoteVersion = `${majorVersion}.${minorVersion}.${buildVersion}.${revisionVersion}`;

  return {
    updateAvailable: isNewerVersion(currentVersion, remoteVersion),
    updateUrl: platformInfo.updateUrl,
    infoUrl: platformInfo.infoUrl,
    version: remoteVersion,
  };
};
