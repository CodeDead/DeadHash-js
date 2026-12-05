import { useCallback, useMemo, useRef, useState } from 'react';
import { DEFAULT_ALGORITHM_OPTIONS } from '../constants/algorithms';
import {
  calculateFileHash,
  calculateTextHash,
  cancelFileHash,
  cancelTextHash,
} from '../services/tauri';
import {
  HashActionsContext,
  HashAlgorithmsContext,
  HashFileContext,
  HashFileProgressContext,
  HashTextContext,
} from './hashContext';
import {
  INITIAL_FILE_STATE,
  INITIAL_TEXT_STATE,
  beginCalculation,
  createCalcTracker,
  finishCalculation,
  invalidateCalculation,
  loadInitialAlgorithms,
  parseFileOutcome,
  parseTextOutcome,
} from './hashState';
import { writeStoredValue } from './storage';

export const HashProvider = ({ children }) => {
  const [algorithms, setAlgorithms] = useState(() => loadInitialAlgorithms());
  const [fileState, setFileState] = useState(INITIAL_FILE_STATE);
  const [fileProgress, setFileProgress] = useState(null);
  const [textState, setTextState] = useState(INITIAL_TEXT_STATE);
  const fileTrackerRef = useRef(createCalcTracker());
  const textTrackerRef = useRef(createCalcTracker());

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
    const activeCalcId = invalidateCalculation(fileTrackerRef.current);
    if (activeCalcId !== null) {
      cancelFileHash(activeCalcId).catch(() => {
        // Ignore if calculation already completed
      });
    }
  }, []);

  const invalidateActiveTextCalculation = useCallback(() => {
    const activeCalcId = invalidateCalculation(textTrackerRef.current);
    if (activeCalcId !== null) {
      cancelTextHash(activeCalcId).catch(() => {
        // Ignore if calculation already completed
      });
    }
  }, []);

  const setFilePath = useCallback(
    (path) => {
      invalidateActiveFileCalculation();
      setFileProgress(null);
      setFileState((prev) => ({
        ...prev,
        path,
        hashes: null,
        stats: null,
        loading: false,
        cancelling: false,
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
    setFileProgress(null);
    setFileState(INITIAL_FILE_STATE);
  }, [invalidateActiveFileCalculation]);

  const runFileCalculation = useCallback(async () => {
    if (!fileState.path || !hasEnabledAlgorithms) return;
    const calcId = beginCalculation(fileTrackerRef.current);
    if (calcId === null) return;

    setFileProgress({ bytesProcessed: 0, totalBytes: 0, percentage: 0 });
    setFileState((prev) => ({
      ...prev,
      hashes: null,
      stats: null,
      error: null,
      loading: true,
      cancelling: false,
    }));

    try {
      const outcome = await calculateFileHash(
        fileState.path,
        algorithms,
        (progress) => {
          if (fileTrackerRef.current.latestId !== calcId) return;
          setFileProgress(progress);
        },
        calcId,
      );

      if (!finishCalculation(fileTrackerRef.current, calcId)) return;
      setFileProgress(null);

      const parsed = parseFileOutcome(outcome);
      if (parsed.cancelled) {
        setFileState((prev) => ({
          ...prev,
          stats: null,
          loading: false,
          cancelling: false,
        }));
        return;
      }

      setFileState((prev) => ({
        ...prev,
        hashes: parsed.hashes,
        stats: parsed.stats,
        loading: false,
        cancelling: false,
      }));
    } catch (error) {
      if (!finishCalculation(fileTrackerRef.current, calcId)) return;
      setFileProgress(null);
      setFileState((prev) => ({
        ...prev,
        stats: null,
        error: String(error),
        loading: false,
        cancelling: false,
      }));
    }
  }, [fileState.path, algorithms, hasEnabledAlgorithms]);

  const cancelFileCalculation = useCallback(() => {
    if (!fileTrackerRef.current.loading) return;
    const activeCalcId = fileTrackerRef.current.activeId;
    setFileState((prev) => (prev.loading ? { ...prev, cancelling: true } : prev));
    cancelFileHash(activeCalcId).catch(() => {
      // Ignore if calculation already completed
    });
  }, []);

  const setTextInput = useCallback(
    (input) => {
      invalidateActiveTextCalculation();
      setTextState((prev) => ({
        ...prev,
        input,
        hashes: null,
        error: null,
        loading: false,
      }));
    },
    [invalidateActiveTextCalculation],
  );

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
    invalidateActiveTextCalculation();
    setTextState(INITIAL_TEXT_STATE);
  }, [invalidateActiveTextCalculation]);

  const runTextCalculation = useCallback(async () => {
    if (!hasEnabledAlgorithms) return;
    const calcId = beginCalculation(textTrackerRef.current);
    if (calcId === null) return;

    setTextState((prev) => ({ ...prev, hashes: null, error: null, loading: true }));
    try {
      const outcome = await calculateTextHash(textState.input, algorithms, calcId);
      if (!finishCalculation(textTrackerRef.current, calcId)) return;

      const parsed = parseTextOutcome(outcome);
      if (parsed.cancelled) {
        setTextState((prev) => ({ ...prev, loading: false }));
        return;
      }

      setTextState((prev) => ({
        ...prev,
        hashes: parsed.hashes,
        loading: false,
      }));
    } catch (error) {
      if (!finishCalculation(textTrackerRef.current, calcId)) return;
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

  const fileValue = useMemo(
    () => ({
      file: fileState,
      runFileCalculation,
    }),
    [fileState, runFileCalculation],
  );

  const textValue = useMemo(
    () => ({
      text: textState,
      runTextCalculation,
    }),
    [textState, runTextCalculation],
  );

  return (
    <HashActionsContext.Provider value={actionsValue}>
      <HashAlgorithmsContext.Provider value={algorithmsValue}>
        <HashFileContext.Provider value={fileValue}>
          <HashFileProgressContext.Provider value={fileProgress}>
            <HashTextContext.Provider value={textValue}>{children}</HashTextContext.Provider>
          </HashFileProgressContext.Provider>
        </HashFileContext.Provider>
      </HashAlgorithmsContext.Provider>
    </HashActionsContext.Provider>
  );
};
