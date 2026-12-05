export const CRYPTO_ALGORITHMS = [
  { key: 'md4', label: 'MD4', defaultEnabled: true },
  { key: 'md5', label: 'MD5', defaultEnabled: true },
  { key: 'sha1', label: 'SHA-1', defaultEnabled: true },
  { key: 'sha224', label: 'SHA-224', defaultEnabled: true },
  { key: 'sha256', label: 'SHA-256', defaultEnabled: true },
  { key: 'sha384', label: 'SHA-384', defaultEnabled: true },
  { key: 'sha512', label: 'SHA-512', defaultEnabled: true },
  { key: 'sha3256', label: 'SHA3-256', defaultEnabled: true },
  { key: 'sha3512', label: 'SHA3-512', defaultEnabled: true },
  { key: 'ripemd160', label: 'RIPEMD-160', defaultEnabled: true },
  { key: 'blake3', label: 'BLAKE3', defaultEnabled: true },
];

export const CRC_ALGORITHMS = [
  { key: 'crc1', label: 'CRC1', defaultEnabled: false },
  { key: 'crc8', label: 'CRC8', defaultEnabled: false },
  { key: 'crc16', label: 'CRC16', defaultEnabled: false },
  { key: 'crc24', label: 'CRC24', defaultEnabled: false },
  { key: 'crc32', label: 'CRC32', defaultEnabled: true },
];

export const NON_CRYPTO_ALGORITHMS = [{ key: 'xxh364', label: 'XXH3-64', defaultEnabled: false }];

export const ALL_ALGORITHMS = [...CRYPTO_ALGORITHMS, ...CRC_ALGORITHMS, ...NON_CRYPTO_ALGORITHMS];

export const DEFAULT_ALGORITHM_OPTIONS = Object.fromEntries(
  ALL_ALGORITHMS.map(({ key, defaultEnabled }) => [key, defaultEnabled]),
);
