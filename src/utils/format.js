const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';

  let unitIndex = Math.max(
    0,
    Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1),
  );
  let value = bytes / 1024 ** unitIndex;

  if (unitIndex === 0) {
    if (value < 1) {
      const subByte = value.toFixed(2);
      if (Number(subByte) < 1) return `${subByte} B`;
      return '1 B';
    }
    const rounded = Math.round(value);
    if (rounded < 1024) return `${rounded} B`;
    unitIndex = 1;
    value = rounded / 1024;
  }

  let decimals = value >= 100 ? 0 : value >= 10 ? 1 : 2;
  let formatted = value.toFixed(decimals);
  let numeric = Number(formatted);

  if (decimals === 2 && numeric >= 10) {
    decimals = 1;
    formatted = value.toFixed(decimals);
    numeric = Number(formatted);
  }
  if (decimals === 1 && numeric >= 100) {
    decimals = 0;
    formatted = value.toFixed(decimals);
    numeric = Number(formatted);
  }
  if (numeric >= 1024 && unitIndex < BYTE_UNITS.length - 1) {
    unitIndex += 1;
    value = bytes / 1024 ** unitIndex;
    formatted = value.toFixed(2);
  }

  return `${formatted} ${BYTE_UNITS[unitIndex]}`;
};

export const formatDuration = (elapsedMs) => {
  if (!Number.isFinite(elapsedMs) || elapsedMs < 0) return '0 ms';
  if (elapsedMs < 1) return '< 1 ms';
  const roundedMs = Math.round(elapsedMs);
  if (roundedMs < 1000) return `${roundedMs} ms`;
  if (elapsedMs < 60_000) {
    const seconds = elapsedMs / 1000;
    const decimals = seconds >= 10 ? 1 : 2;
    let formattedSeconds = seconds.toFixed(decimals);
    if (decimals === 2 && Number(formattedSeconds) >= 10) {
      formattedSeconds = seconds.toFixed(1);
    }
    if (Number(formattedSeconds) < 60) {
      return `${formattedSeconds} s`;
    }
  }
  const totalSeconds = Math.round(elapsedMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}m ${seconds}s`;
};

export const formatThroughput = (totalBytes, elapsedMs) => {
  if (
    !Number.isFinite(totalBytes) ||
    totalBytes <= 0 ||
    !Number.isFinite(elapsedMs) ||
    elapsedMs <= 0
  ) {
    return null;
  }

  const bytesPerSecond = totalBytes / (elapsedMs / 1000);
  return `${formatBytes(bytesPerSecond)}/s`;
};

export const clampProgressPercentage = (raw) => {
  if (!Number.isFinite(raw) || raw <= 0) return 0;
  if (raw >= 100) return 100;
  return Math.min(99, Math.floor(raw));
};

export const formatHash = (hash, uppercase = false) => {
  if (typeof hash !== 'string') return '';
  return uppercase ? hash.toUpperCase() : hash.toLowerCase();
};

export const formatHashesCase = (hashes, uppercase = false) => {
  if (!Array.isArray(hashes)) return [];
  return hashes.map((item) => ({
    ...item,
    hash: formatHash(item.hash, uppercase),
  }));
};

export const formatHashesForClipboard = (hashes, uppercase = false) =>
  formatHashesCase(hashes, uppercase)
    .map((item) => `${item.type}: ${item.hash}`)
    .join('\n');

export const getFileNameFromPath = (filePath) => {
  if (typeof filePath !== 'string') return '';
  const trimmed = filePath.replace(/[\\/]+$/, '');
  if (!trimmed) return filePath;
  const parts = trimmed.split(/[\\/]/);
  return parts[parts.length - 1] || trimmed;
};

export const buildDisambiguatedParents = (paths) => {
  const result = new Map();
  if (!Array.isArray(paths) || paths.length < 2) return result;

  const byFileName = new Map();
  for (const rawPath of paths) {
    if (typeof rawPath !== 'string' || !rawPath) continue;
    const name = getFileNameFromPath(rawPath);
    const list = byFileName.get(name);
    if (list) {
      list.push(rawPath);
    } else {
      byFileName.set(name, [rawPath]);
    }
  }

  for (const collidingPaths of byFileName.values()) {
    if (collidingPaths.length < 2) continue;
    const dirSegmentsByPath = collidingPaths.map((p) => {
      const trimmed = p.replace(/[\\/]+$/, '');
      const segments = trimmed.split(/[\\/]/).filter(Boolean);
      return { path: p, dirs: segments.slice(0, -1) };
    });

    let maxDepth = 0;
    for (const entry of dirSegmentsByPath) {
      if (entry.dirs.length > maxDepth) {
        maxDepth = entry.dirs.length;
      }
    }
    const getParentLabel = (entry, currentDepth) => {
      if (entry.dirs.length === 0) {
        return entry.path.startsWith('/') ? '/' : '';
      }
      return entry.dirs.slice(-currentDepth).join('/');
    };

    let depth = 1;
    while (depth < maxDepth) {
      const labels = new Set(dirSegmentsByPath.map((entry) => getParentLabel(entry, depth)));
      if (labels.size === dirSegmentsByPath.length) break;
      depth += 1;
    }

    for (const entry of dirSegmentsByPath) {
      const label = getParentLabel(entry, depth);
      if (label) {
        result.set(entry.path, label);
      }
    }
  }

  return result;
};

export const formatMultiFileHashesForClipboard = (entries, uppercase = false) => {
  if (!Array.isArray(entries) || entries.length === 0) return '';
  return entries
    .filter((entry) => entry?.hashes?.length > 0)
    .map((entry) => {
      const path = entry.filePath ?? entry.path ?? '';
      const name = entry.fileName || getFileNameFromPath(path);
      const header = path && path !== name ? `${name} (${path})` : name || path;
      return `${header}\n${formatHashesForClipboard(entry.hashes, uppercase)}`;
    })
    .join('\n\n');
};
