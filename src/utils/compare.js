import { ALL_ALGORITHMS } from '../constants/algorithms.js';

const HEX_PATTERN = /^[0-9a-f]+$/i;

const ALGORITHMS_BY_KEY = Object.fromEntries(ALL_ALGORITHMS.map((alg) => [alg.key, alg]));

const CANDIDATE_KEYS_BY_HEX_LENGTH = {
  2: ['crc1', 'crc8'],
  4: ['crc16'],
  6: ['crc24'],
  8: ['crc32', 'xxh32'],
  16: ['xxh364'],
  32: ['md4', 'md5', 'xxh3128'],
  40: ['sha1', 'ripemd160'],
  56: ['sha224'],
  64: ['sha256', 'sha3256', 'blake2s256', 'blake3'],
  96: ['sha384'],
  128: ['sha512', 'sha3512', 'blake2b512'],
};

export const normalizeCompareHash = (rawValue) => {
  const trimmed = rawValue?.trim() ?? '';
  if (!trimmed) return '';
  const withoutPrefix = trimmed.replace(/^0x/i, '');
  const collapsed = withoutPrefix.replace(/[\s:]+/g, '');
  if (collapsed && HEX_PATTERN.test(collapsed)) {
    return collapsed;
  }
  return trimmed;
};

export const analyzeCompareHash = (rawValue, enabledAlgorithms) => {
  const normalized = normalizeCompareHash(rawValue);
  if (!normalized) return null;

  const isValidHex = HEX_PATTERN.test(normalized);
  const keys = isValidHex ? (CANDIDATE_KEYS_BY_HEX_LENGTH[normalized.length] ?? []) : [];
  const candidates = keys.map((key) => ALGORITHMS_BY_KEY[key]).filter(Boolean);
  const disabledCandidates = enabledAlgorithms
    ? candidates.filter((alg) => !enabledAlgorithms[alg.key])
    : [];
  const allCandidatesDisabled =
    candidates.length > 0 && disabledCandidates.length === candidates.length;

  return {
    trimmed: normalized,
    length: normalized.length,
    isValidHex,
    candidates,
    disabledCandidates,
    allCandidatesDisabled,
  };
};

export const evaluateComparison = (hashes, rawCompareHash, enabledAlgorithms) => {
  const analysis = analyzeCompareHash(rawCompareHash, enabledAlgorithms);
  if (!analysis || !hashes?.length) return null;

  const lower = analysis.trimmed.toLowerCase();
  const matches = hashes.filter((item) => item.hash.toLowerCase() === lower);

  if (matches.length > 0) {
    return {
      matched: true,
      matchedTypes: matches.map((item) => item.type),
      missingDisabledCandidates: [],
      missingUncalculatedCandidates: [],
      analysis,
    };
  }

  const calculatedTypes = new Set(hashes.map((item) => item.type));
  const missingCandidates = analysis.candidates.filter((alg) => !calculatedTypes.has(alg.label));
  const missingDisabledCandidates = enabledAlgorithms
    ? missingCandidates.filter((alg) => !enabledAlgorithms[alg.key])
    : [];
  const missingUncalculatedCandidates = enabledAlgorithms
    ? missingCandidates.filter((alg) => Boolean(enabledAlgorithms[alg.key]))
    : [];

  return {
    matched: false,
    matchedTypes: [],
    missingDisabledCandidates,
    missingUncalculatedCandidates,
    analysis,
  };
};

export const evaluateMultiFileComparison = (results, rawCompareHash, enabledAlgorithms) => {
  const completedItems = Array.isArray(results)
    ? results.filter((item) => item?.status === 'completed' && item.hashes?.length > 0)
    : [];
  const analysis = analyzeCompareHash(rawCompareHash, enabledAlgorithms);
  if (!analysis || completedItems.length === 0) return null;

  const matchesByPath = new Map();
  const matchedTypes = [];
  const seenTypes = new Set();

  for (const item of completedItems) {
    const itemResult = evaluateComparison(item.hashes, rawCompareHash, enabledAlgorithms);
    if (itemResult?.matched) {
      matchesByPath.set(item.path, new Set(itemResult.matchedTypes));
      for (const type of itemResult.matchedTypes) {
        if (!seenTypes.has(type)) {
          seenTypes.add(type);
          matchedTypes.push(type);
        }
      }
    }
  }

  if (matchesByPath.size > 0) {
    return {
      matched: true,
      matchedCount: matchesByPath.size,
      matchedTypes,
      matchesByPath,
      missingDisabledCandidates: [],
      missingUncalculatedCandidates: [],
      analysis,
    };
  }

  const calculatedTypes = new Set();
  for (const item of completedItems) {
    for (const hashItem of item.hashes) {
      calculatedTypes.add(hashItem.type);
    }
  }
  const missingCandidates = analysis.candidates.filter((alg) => !calculatedTypes.has(alg.label));
  const missingDisabledCandidates = enabledAlgorithms
    ? missingCandidates.filter((alg) => !enabledAlgorithms[alg.key])
    : [];
  const missingUncalculatedCandidates = enabledAlgorithms
    ? missingCandidates.filter((alg) => Boolean(enabledAlgorithms[alg.key]))
    : [];

  return {
    matched: false,
    matchedCount: 0,
    matchedTypes: [],
    matchesByPath,
    missingDisabledCandidates,
    missingUncalculatedCandidates,
    analysis,
  };
};
