import { useCallback, useMemo, useRef, useState } from 'react';
import { ALL_ALGORITHMS, DEFAULT_ALGORITHM_OPTIONS } from '../constants/algorithms';
import { calculateFileHash, calculateTextHash, cancelFileHash } from '../services/tauri';
import { HashActionsContext, HashAlgorithmsContext, HashContext } from './hashContext';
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
  cancelling: false,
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
  const fileCalcIdRef = useRef(0);
  const activeFileCalcIdRef = useRef(null);
  const fileLoadingRef = useRef(false);
  const textCalcIdRef = useRef(0);
  const textLoadingRef = useRef(false);

  const hasEnabledAlgorithms = useMemo(() => Object.values(algorithms).some(Boolean), [algorithms]);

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

  const invalidateActiveFileCalculation = useCallback(() => {
    const activeCalcId = activeFileCalcIdRef.current;
    fileCalcIdRef.current += 1;
    activeFileCalcIdRef.current = null;
    if (fileLoadingRef.current) {
      fileLoadingRef.current = false;
      cancelFileHash(activeCalcId).catch(() => {
        // Ignore if calculation already completed
      });
    }
  }, []);

  const setFilePath = useCallback(
    (path) => {
      invalidateActiveFileCalculation();
      setFileState((prev) => ({
        ...prev,
        path,
        hashes: null,
        stats: null,
        loading: false,
        cancelling: false,
        progress: null,
        error: null,
      }));
    },
    [invalidateActiveFileCalculation],
  );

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
    invalidateActiveFileCalculation();
    setFileState(INITIAL_FILE_STATE);
  }, [invalidateActiveFileCalculation]);

  const runFileCalculation = useCallback(async () => {
    if (fileLoadingRef.current || !fileState.path || !hasEnabledAlgorithms) return;

    const calcId = fileCalcIdRef.current + 1;
    fileCalcIdRef.current = calcId;
    activeFileCalcIdRef.current = calcId;
    fileLoadingRef.current = true;

    setFileState((prev) => ({
      ...prev,
      hashes: null,
      stats: null,
      error: null,
      loading: true,
      cancelling: false,
      progress: { bytesProcessed: 0, totalBytes: 0, percentage: 0 },
    }));

    try {
      const outcome = await calculateFileHash(
        fileState.path,
        algorithms,
        (progress) => {
          if (fileCalcIdRef.current !== calcId) return;
          setFileState((prev) => (prev.loading ? { ...prev, progress } : prev));
        },
        calcId,
      );

      if (fileCalcIdRef.current !== calcId) return;
      fileLoadingRef.current = false;
      activeFileCalcIdRef.current = null;

      if (outcome?.status === 'cancelled') {
        setFileState((prev) => ({
          ...prev,
          stats: null,
          loading: false,
          cancelling: false,
          progress: null,
        }));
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
        cancelling: false,
        progress: null,
      }));
    } catch (error) {
      if (fileCalcIdRef.current !== calcId) return;
      fileLoadingRef.current = false;
      activeFileCalcIdRef.current = null;
      setFileState((prev) => ({
        ...prev,
        stats: null,
        error: String(error),
        loading: false,
        cancelling: false,
        progress: null,
      }));
    }
  }, [fileState.path, algorithms, hasEnabledAlgorithms]);

  const cancelFileCalculation = useCallback(() => {
    if (!fileLoadingRef.current) return;
    const activeCalcId = activeFileCalcIdRef.current;
    setFileState((prev) => (prev.loading ? { ...prev, cancelling: true } : prev));
    cancelFileHash(activeCalcId).catch(() => {
      // Ignore if calculation already completed
    });
  }, []);

  const setTextInput = useCallback((input) => {
    textCalcIdRef.current += 1;
    textLoadingRef.current = false;
    setTextState((prev) => ({
      ...prev,
      input,
      hashes: null,
      error: null,
      loading: false,
    }));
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
    textCalcIdRef.current += 1;
    textLoadingRef.current = false;
    setTextState(INITIAL_TEXT_STATE);
  }, []);

  const runTextCalculation = useCallback(async () => {
    if (textLoadingRef.current || !hasEnabledAlgorithms) return;

    const calcId = textCalcIdRef.current + 1;
    textCalcIdRef.current = calcId;
    textLoadingRef.current = true;

    setTextState((prev) => ({ ...prev, hashes: null, error: null, loading: true }));
    try {
      const result = await calculateTextHash(textState.input, algorithms);
      if (textCalcIdRef.current !== calcId) return;
      textLoadingRef.current = false;
      setTextState((prev) => ({
        ...prev,
        hashes: result?.length > 0 ? result : null,
        loading: false,
      }));
    } catch (error) {
      if (textCalcIdRef.current !== calcId) return;
      textLoadingRef.current = false;
      setTextState((prev) => ({ ...prev, error: String(error), loading: false }));
    }
  }, [textState.input, algorithms, hasEnabledAlgorithms]);

  const actionsValue = useMemo(
    () => ({
      setAlgorithmEnabled,
      resetAlgorithms,
      setFilePath,
      setFileComparing,
      setFileCompareHash,
      setFileError,
      clearFile,
      cancelFileCalculation,
      setTextInput,
      setTextComparing,
      setTextCompareHash,
      setTextError,
      clearText,
    }),
    [
      setAlgorithmEnabled,
      resetAlgorithms,
      setFilePath,
      setFileComparing,
      setFileCompareHash,
      setFileError,
      clearFile,
      cancelFileCalculation,
      setTextInput,
      setTextComparing,
      setTextCompareHash,
      setTextError,
      clearText,
    ],
  );

  const algorithmsValue = useMemo(
    () => ({
      algorithms,
      hasEnabledAlgorithms,
    }),
    [algorithms, hasEnabledAlgorithms],
  );

  const value = useMemo(
    () => ({
      algorithms,
      hasEnabledAlgorithms,
      file: fileState,
      text: textState,
      runFileCalculation,
      runTextCalculation,
      ...actionsValue,
    }),
    [
      algorithms,
      hasEnabledAlgorithms,
      fileState,
      textState,
      runFileCalculation,
      runTextCalculation,
      actionsValue,
    ],
  );

  return (
    <HashActionsContext.Provider value={actionsValue}>
      <HashAlgorithmsContext.Provider value={algorithmsValue}>
        <HashContext.Provider value={value}>{children}</HashContext.Provider>
      </HashAlgorithmsContext.Provider>
    </HashActionsContext.Provider>
  );
};
