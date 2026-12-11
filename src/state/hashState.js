import { ALL_ALGORITHMS } from '../constants/algorithms.js';
import { readStoredBoolean } from './storage.js';

export const loadInitialAlgorithms = (storage) =>
  Object.fromEntries(
    ALL_ALGORITHMS.map(({ key, defaultEnabled }) => [
      key,
      readStoredBoolean(key, defaultEnabled, storage),
    ]),
  );

export const INITIAL_FILE_STATE = {
  path: null,
  hashes: null,
  stats: null,
  comparing: false,
  compareHash: '',
  loading: false,
  cancelling: false,
  error: null,
};

export const INITIAL_FILES_STATE = {
  paths: [],
  results: null,
  stats: null,
  calculatedAlgorithms: null,
  comparing: false,
  compareHash: '',
  loading: false,
  cancelling: false,
  resolving: false,
  retryingPath: null,
  error: null,
};

export const INITIAL_TEXT_STATE = {
  input: '',
  hashes: null,
  stats: null,
  comparing: false,
  compareHash: '',
  loading: false,
  cancelling: false,
  error: null,
};

export const createCalcTracker = () => ({
  latestId: 0,
  activeId: null,
  loading: false,
});

export const beginCalculation = (tracker) => {
  if (tracker.loading) return null;
  const calcId = tracker.latestId + 1;
  tracker.latestId = calcId;
  tracker.activeId = calcId;
  tracker.loading = true;
  return calcId;
};

export const invalidateCalculation = (tracker) => {
  const activeCalcId = tracker.activeId;
  tracker.latestId += 1;
  tracker.activeId = null;
  if (tracker.loading) {
    tracker.loading = false;
    return activeCalcId;
  }
  return null;
};

export const finishCalculation = (tracker, calcId) => {
  if (tracker.latestId !== calcId) return false;
  tracker.loading = false;
  tracker.activeId = null;
  return true;
};

export const createResolvingTracker = () => ({
  count: 0,
});

export const beginResolving = (tracker) => {
  tracker.count += 1;
  return tracker.count === 1;
};

export const endResolving = (tracker) => {
  if (tracker.count <= 0) return false;
  tracker.count -= 1;
  return tracker.count === 0;
};

export const isResolvingActive = (tracker) => tracker.count > 0;

export const parseFileOutcome = (outcome) => {
  if (outcome?.status === 'cancelled') {
    return { cancelled: true, hashes: null, stats: null };
  }
  const hashes = outcome?.hashes?.length > 0 ? outcome.hashes : null;
  const stats =
    hashes && typeof outcome?.totalBytes === 'number' && typeof outcome?.elapsedMs === 'number'
      ? { totalBytes: outcome.totalBytes, elapsedMs: outcome.elapsedMs }
      : null;
  return { cancelled: false, hashes, stats };
};

export const parseTextOutcome = (outcome) => {
  if (outcome?.status === 'cancelled') {
    return { cancelled: true, hashes: null, stats: null };
  }
  const list = Array.isArray(outcome) ? outcome : outcome?.hashes;
  const hashes = list?.length > 0 ? list : null;
  const stats =
    hashes && typeof outcome?.totalBytes === 'number' && typeof outcome?.elapsedMs === 'number'
      ? { totalBytes: outcome.totalBytes, elapsedMs: outcome.elapsedMs }
      : null;
  return { cancelled: false, hashes, stats };
};

export const mergeFilePaths = (existingPaths, incomingPaths) => {
  const existing = Array.isArray(existingPaths) ? existingPaths : [];
  const incoming = Array.isArray(incomingPaths) ? incomingPaths : [];
  const seen = new Set(existing);
  const merged = [...existing];

  for (const path of incoming) {
    if (typeof path === 'string' && path.length > 0 && !seen.has(path)) {
      seen.add(path);
      merged.push(path);
    }
  }

  return merged;
};

export const removeFilePath = (existingPaths, pathToRemove) => {
  if (!Array.isArray(existingPaths)) return [];
  return existingPaths.filter((path) => path !== pathToRemove);
};

export const computeFilesBatchStats = (results, fallbackElapsedMs = null) => {
  if (!Array.isArray(results) || results.length === 0) return null;

  let totalBytes = 0;
  let summedElapsedMs = 0;
  let hasElapsedMs = false;
  let completedCount = 0;
  let errorCount = 0;

  for (const item of results) {
    if (item?.status === 'completed') {
      completedCount += 1;
      if (typeof item.stats?.totalBytes === 'number') {
        totalBytes += item.stats.totalBytes;
      }
      if (typeof item.stats?.elapsedMs === 'number') {
        summedElapsedMs += item.stats.elapsedMs;
        hasElapsedMs = true;
      }
    } else {
      errorCount += 1;
    }
  }

  const elapsedMs =
    typeof fallbackElapsedMs === 'number'
      ? fallbackElapsedMs
      : hasElapsedMs
        ? summedElapsedMs
        : null;

  if (completedCount === 0 || elapsedMs === null) return null;

  return {
    totalBytes,
    elapsedMs,
    completedCount,
    errorCount,
  };
};

export const applyFilesPathsAddition = (prevState, incomingPaths) => {
  const merged = mergeFilePaths(prevState.paths, incomingPaths);
  if (merged.length === prevState.paths.length) {
    return { changed: false, state: prevState };
  }
  return {
    changed: true,
    state: {
      ...prevState,
      paths: merged,
      results: null,
      stats: null,
      calculatedAlgorithms: null,
      loading: false,
      cancelling: false,
      retryingPath: null,
      error: null,
    },
  };
};

export const hasCompletedHashRows = (results) =>
  Array.isArray(results) &&
  results.some((item) => item?.status === 'completed' && item.hashes?.length > 0);

export const applyFilesPathRemoval = (prevState, targetPath) => {
  const nextPaths = removeFilePath(prevState.paths, targetPath);
  const filteredResults = prevState.results
    ? prevState.results.filter((item) => item.path !== targetPath)
    : null;
  const nextResults = filteredResults && filteredResults.length > 0 ? filteredResults : null;
  const nextStats = nextResults ? computeFilesBatchStats(nextResults) : null;
  return {
    ...prevState,
    paths: nextPaths,
    results: nextResults,
    stats: nextStats,
    calculatedAlgorithms: hasCompletedHashRows(nextResults) ? prevState.calculatedAlgorithms : null,
    loading: false,
    cancelling: false,
    retryingPath: prevState.retryingPath === targetPath ? null : prevState.retryingPath,
    error: null,
  };
};

export const resolveRetryAlgorithms = (results, calculatedAlgorithms, currentAlgorithms) => {
  if (hasCompletedHashRows(results) && calculatedAlgorithms) {
    return calculatedAlgorithms;
  }
  return currentAlgorithms ?? null;
};

export const hasAlgorithmDivergence = (calculatedTypes, enabledAlgorithms) => {
  if (!enabledAlgorithms) return false;
  const calcSet = calculatedTypes instanceof Set ? calculatedTypes : new Set(calculatedTypes ?? []);
  if (calcSet.size === 0) return false;

  const enabledLabels = new Set();
  for (const { key, label } of ALL_ALGORITHMS) {
    if (enabledAlgorithms[key]) enabledLabels.add(label);
  }
  if (enabledLabels.size !== calcSet.size) return true;
  for (const label of enabledLabels) {
    if (!calcSet.has(label)) return true;
  }
  return false;
};

export const parseFilesOutcome = (outcome) => {
  if (outcome?.status === 'cancelled') {
    return { cancelled: true, results: null, stats: null };
  }

  const rawResults = Array.isArray(outcome?.results) ? outcome.results : [];
  const results = rawResults.map((item) => {
    if (item?.status === 'completed') {
      const hashes = Array.isArray(item.hashes) ? item.hashes : [];
      const stats =
        typeof item.totalBytes === 'number' && typeof item.elapsedMs === 'number'
          ? { totalBytes: item.totalBytes, elapsedMs: item.elapsedMs }
          : null;
      return {
        status: 'completed',
        path: item.path,
        hashes,
        stats,
      };
    }
    return {
      status: 'error',
      path: item?.path ?? '',
      error: String(item?.error ?? ''),
    };
  });

  if (results.length === 0) {
    return { cancelled: false, results: null, stats: null };
  }

  let completedCount = 0;
  let errorCount = 0;
  for (const item of results) {
    if (item.status === 'completed') {
      completedCount += 1;
    } else {
      errorCount += 1;
    }
  }

  const stats =
    completedCount > 0 &&
    typeof outcome?.totalBytes === 'number' &&
    typeof outcome?.elapsedMs === 'number'
      ? {
          totalBytes: outcome.totalBytes,
          elapsedMs: outcome.elapsedMs,
          completedCount,
          errorCount,
        }
      : null;

  return { cancelled: false, results, stats };
};
