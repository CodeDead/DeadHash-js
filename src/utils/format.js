const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';

  const unitIndex = Math.max(
    0,
    Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1),
  );
  const value = bytes / 1024 ** unitIndex;
  const formatted =
    unitIndex === 0
      ? value < 1
        ? value.toFixed(2)
        : Math.round(value).toString()
      : value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2);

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
    const formattedSeconds = seconds.toFixed(decimals);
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
