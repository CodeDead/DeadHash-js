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

const normalizeCompareHash = (rawValue) => {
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
  const allCandidatesDisabled =
    Boolean(enabledAlgorithms) &&
    candidates.length > 0 &&
    candidates.every((alg) => !enabledAlgorithms[alg.key]);

  return {
    trimmed: normalized,
    length: normalized.length,
    isValidHex,
    candidates,
    allCandidatesDisabled,
  };
};

const partitionMissingCandidates = (candidates, calculatedTypes, enabledAlgorithms) => {
  const missingCandidates = candidates.filter((alg) => !calculatedTypes.has(alg.label));
  return {
    missingDisabledCandidates: enabledAlgorithms
      ? missingCandidates.filter((alg) => !enabledAlgorithms[alg.key])
      : [],
    missingUncalculatedCandidates: enabledAlgorithms
      ? missingCandidates.filter((alg) => Boolean(enabledAlgorithms[alg.key]))
      : [],
  };
};

export const buildCompareMismatchDetails = (comparison, t) => {
  if (!comparison || comparison.matched) return [];
  if (!comparison.analysis.isValidHex) {
    return [t.compareInvalidHex];
  }

  const details = [];
  if (comparison.missingUncalculatedCandidates.length > 0) {
    const uncalculatedLabels = comparison.missingUncalculatedCandidates
      .map((alg) => alg.label)
      .join(', ');
    details.push(t.compareRecalculateHint.replace('{x}', uncalculatedLabels));
  }
  if (comparison.missingDisabledCandidates.length > 0) {
    const disabledLabels = comparison.missingDisabledCandidates.map((alg) => alg.label).join(', ');
    details.push(t.compareDisabledHint.replace('{x}', disabledLabels));
  }
  return details;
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
  const { missingDisabledCandidates, missingUncalculatedCandidates } = partitionMissingCandidates(
    analysis.candidates,
    calculatedTypes,
    enabledAlgorithms,
  );

  return {
    matched: false,
    matchedTypes: [],
    missingDisabledCandidates,
    missingUncalculatedCandidates,
    analysis,
  };
};

const getCompletedItems = (results) =>
  Array.isArray(results)
    ? results.filter((item) => item?.status === 'completed' && item.hashes?.length > 0)
    : [];

export const evaluateMultiFileComparison = (results, rawCompareHash, enabledAlgorithms) => {
  const completedItems = getCompletedItems(results);
  const analysis = analyzeCompareHash(rawCompareHash, enabledAlgorithms);
  if (!analysis || completedItems.length === 0) return null;

  const lower = analysis.trimmed.toLowerCase();
  const matchesByPath = new Map();
  const matchedTypes = [];
  const seenTypes = new Set();

  for (const item of completedItems) {
    let rowMatchedTypes = null;
    for (const hashItem of item.hashes) {
      if (hashItem.hash.toLowerCase() === lower) {
        if (!rowMatchedTypes) rowMatchedTypes = new Set();
        rowMatchedTypes.add(hashItem.type);
        if (!seenTypes.has(hashItem.type)) {
          seenTypes.add(hashItem.type);
          matchedTypes.push(hashItem.type);
        }
      }
    }
    if (rowMatchedTypes) {
      matchesByPath.set(item.path, rowMatchedTypes);
    }
  }

  if (matchesByPath.size > 0) {
    return {
      matched: true,
      matchedCount: matchesByPath.size,
      totalCompleted: completedItems.length,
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
  const { missingDisabledCandidates, missingUncalculatedCandidates } = partitionMissingCandidates(
    analysis.candidates,
    calculatedTypes,
    enabledAlgorithms,
  );

  return {
    matched: false,
    matchedCount: 0,
    totalCompleted: completedItems.length,
    matchedTypes: [],
    matchesByPath,
    missingDisabledCandidates,
    missingUncalculatedCandidates,
    analysis,
  };
};

const compareAlgorithmNames = (a, b) => (a.type < b.type ? -1 : a.type > b.type ? 1 : 0);

export const detectDuplicateFiles = (results) => {
  const completedItems = getCompletedItems(results);

  const signatureToPaths = new Map();
  for (const item of completedItems) {
    const hashes = item.hashes;
    let isSorted = true;
    for (let i = 1; i < hashes.length; i += 1) {
      if (hashes[i - 1].type > hashes[i].type) {
        isSorted = false;
        break;
      }
    }
    const ordered = isSorted ? hashes : [...hashes].sort(compareAlgorithmNames);
    const parts = new Array(ordered.length);
    for (let i = 0; i < ordered.length; i += 1) {
      parts[i] = `${ordered[i].type}:${String(ordered[i].hash ?? '').toLowerCase()}`;
    }
    const hashSignature = parts.join('|');
    if (!hashSignature) continue;
    const signature =
      typeof item.stats?.totalBytes === 'number'
        ? `size:${item.stats.totalBytes}|${hashSignature}`
        : hashSignature;
    const list = signatureToPaths.get(signature);
    if (list) {
      list.push(item.path);
    } else {
      signatureToPaths.set(signature, [item.path]);
    }
  }

  const groupsByPath = new Map();
  let groupCount = 0;
  let duplicateFileCount = 0;

  for (const paths of signatureToPaths.values()) {
    if (paths.length < 2) continue;
    groupCount += 1;
    duplicateFileCount += paths.length;
    for (const path of paths) {
      groupsByPath.set(path, { groupId: groupCount, count: paths.length });
    }
  }

  return {
    groupsByPath,
    groupCount,
    duplicateFileCount,
  };
};
