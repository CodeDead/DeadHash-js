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

export const INITIAL_TEXT_STATE = {
  input: '',
  hashes: null,
  comparing: false,
  compareHash: '',
  loading: false,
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
    return { cancelled: true, hashes: null };
  }
  const list = Array.isArray(outcome) ? outcome : outcome?.hashes;
  const hashes = list?.length > 0 ? list : null;
  return { cancelled: false, hashes };
};
