const VIRUSTOTAL_FILE_BASE_URL = 'https://www.virustotal.com/gui/file/';
const VIRUSTOTAL_HASH_PRIORITY = ['SHA-256', 'SHA-1', 'MD5'];

export const getVirusTotalHash = (hashes) => {
  if (!Array.isArray(hashes) || hashes.length === 0) return null;

  for (const type of VIRUSTOTAL_HASH_PRIORITY) {
    const match = hashes.find((item) => item?.type === type && item?.hash);
    if (match) return match;
  }

  return null;
};

export const getVirusTotalFileUrl = (hashes) => {
  const match = getVirusTotalHash(hashes);
  if (!match) return null;
  return `${VIRUSTOTAL_FILE_BASE_URL}${encodeURIComponent(match.hash)}`;
};
