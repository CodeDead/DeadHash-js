import { useCallback, useMemo, useState } from 'react';
import { ALL_ALGORITHMS, DEFAULT_ALGORITHM_OPTIONS } from '../constants/algorithms';
import { calculateFileHash, calculateTextHash, cancelFileHash } from '../services/tauri';
import { HashContext } from './hashContext';
import { readStoredBoolean, writeStoredValue } from './storage';

const loadInitialAlgorithms = () =>
  Object.fromEntries(
    ALL_ALGORITHMS.map(({ key, defaultEnabled }) => [key, readStoredBoolean(key, defaultEnabled)]),
  );

const INITIAL_FILE_STATE = {
  path: null,
  hashes: null,
  stats: null,
  comparing: false,
  compareHash: '',
  loading: false,
  progress: null,
  error: null,
};

const INITIAL_TEXT_STATE = {
  input: '',
  hashes: null,
  comparing: false,
  compareHash: '',
  loading: false,
  error: null,
};

export const HashProvider = ({ children }) => {
  const [algorithms, setAlgorithms] = useState(loadInitialAlgorithms);
  const [fileState, setFileState] = useState(INITIAL_FILE_STATE);
  const [textState, setTextState] = useState(INITIAL_TEXT_STATE);

  const setAlgorithmEnabled = useCallback((key, enabled) => {
    writeStoredValue(key, enabled);
    setAlgorithms((prev) => ({ ...prev, [key]: enabled }));
  }, []);

  const resetAlgorithms = useCallback(() => {
    Object.entries(DEFAULT_ALGORITHM_OPTIONS).forEach(([key, value]) => {
      writeStoredValue(key, value);
    });
    setAlgorithms({ ...DEFAULT_ALGORITHM_OPTIONS });
  }, []);

  const setFilePath = useCallback((path) => {
    setFileState((prev) => ({
      ...prev,
      path,
      hashes: null,
      stats: null,
      progress: null,
      error: null,
    }));
  }, []);

  const setFileComparing = useCallback((comparing) => {
    setFileState((prev) => ({ ...prev, comparing }));
  }, []);

  const setFileCompareHash = useCallback((compareHash) => {
    setFileState((prev) => ({ ...prev, compareHash }));
  }, []);

  const setFileError = useCallback((error) => {
    setFileState((prev) => ({ ...prev, error }));
  }, []);

  const clearFile = useCallback(() => {
    setFileState(INITIAL_FILE_STATE);
  }, []);

  const runFileCalculation = useCallback(async () => {
    if (!fileState.path) return;

    setFileState((prev) => ({
      ...prev,
      hashes: null,
      stats: null,
      error: null,
      loading: true,
      progress: { bytesProcessed: 0, totalBytes: 0, percentage: 0 },
    }));

    try {
      const outcome = await calculateFileHash(fileState.path, algorithms, (progress) => {
        setFileState((prev) => (prev.loading ? { ...prev, progress } : prev));
      });

      if (outcome?.status === 'cancelled') {
        setFileState((prev) => ({ ...prev, stats: null, loading: false, progress: null }));
        return;
      }

      const hashes = outcome?.hashes?.length > 0 ? outcome.hashes : null;
      const stats =
        hashes && typeof outcome?.totalBytes === 'number' && typeof outcome?.elapsedMs === 'number'
          ? { totalBytes: outcome.totalBytes, elapsedMs: outcome.elapsedMs }
          : null;
      setFileState((prev) => ({
        ...prev,
        hashes,
        stats,
        loading: false,
        progress: null,
      }));
    } catch (error) {
      setFileState((prev) => ({
        ...prev,
        stats: null,
        error: String(error),
        loading: false,
        progress: null,
      }));
    }
  }, [fileState.path, algorithms]);

  const cancelFileCalculation = useCallback(() => {
    cancelFileHash().catch(() => {
      // Ignore if calculation already completed
    });
  }, []);

  const setTextInput = useCallback((input) => {
    setTextState((prev) => ({ ...prev, input }));
  }, []);

  const setTextComparing = useCallback((comparing) => {
    setTextState((prev) => ({ ...prev, comparing }));
  }, []);

  const setTextCompareHash = useCallback((compareHash) => {
    setTextState((prev) => ({ ...prev, compareHash }));
  }, []);

  const setTextError = useCallback((error) => {
    setTextState((prev) => ({ ...prev, error }));
  }, []);

  const clearText = useCallback(() => {
    setTextState(INITIAL_TEXT_STATE);
  }, []);

  const runTextCalculation = useCallback(async () => {
    if (!textState.input) return;

    setTextState((prev) => ({ ...prev, hashes: null, error: null, loading: true }));
    try {
      const result = await calculateTextHash(textState.input, algorithms);
      setTextState((prev) => ({
        ...prev,
        hashes: result?.length > 0 ? result : null,
        loading: false,
      }));
    } catch (error) {
      setTextState((prev) => ({ ...prev, error: String(error), loading: false }));
    }
  }, [textState.input, algorithms]);

  const value = useMemo(
    () => ({
      algorithms,
      setAlgorithmEnabled,
      resetAlgorithms,
      file: fileState,
      setFilePath,
      setFileComparing,
      setFileCompareHash,
      setFileError,
      clearFile,
      runFileCalculation,
      cancelFileCalculation,
      text: textState,
      setTextInput,
      setTextComparing,
      setTextCompareHash,
      setTextError,
      clearText,
      runTextCalculation,
    }),
    [
      algorithms,
      setAlgorithmEnabled,
      resetAlgorithms,
      fileState,
      setFilePath,
      setFileComparing,
      setFileCompareHash,
      setFileError,
      clearFile,
      runFileCalculation,
      cancelFileCalculation,
      textState,
      setTextInput,
      setTextComparing,
      setTextCompareHash,
      setTextError,
      clearText,
      runTextCalculation,
    ],
  );

  return <HashContext.Provider value={value}>{children}</HashContext.Provider>;
};
