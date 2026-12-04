const BYTE_UNITS = ['B', 'KB', 'MB', 'GB', 'TB'];

export const formatBytes = (bytes) => {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';

  const unitIndex = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), BYTE_UNITS.length - 1);
  const value = bytes / 1024 ** unitIndex;
  const formatted =
    unitIndex === 0
      ? Math.round(value).toString()
      : value.toFixed(value >= 100 ? 0 : value >= 10 ? 1 : 2);

  return `${formatted} ${BYTE_UNITS[unitIndex]}`;
};
