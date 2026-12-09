import { useCallback, useMemo, useRef, useState } from 'react';
import { DEFAULT_ALGORITHM_OPTIONS } from '../constants/algorithms';
import {
  calculateFileHash,
  calculateFilesHash,
  calculateTextHash,
  cancelFileHash,
  cancelFilesHash,
  cancelTextHash,
} from '../services/tauri';
import {
  HashActionsContext,
  HashAlgorithmsContext,
  HashFileContext,
  HashFileProgressContext,
  HashFilesContext,
  HashFilesProgressContext,
  HashTextContext,
} from './hashContext';
import {
  INITIAL_FILES_STATE,
  INITIAL_FILE_STATE,
  INITIAL_TEXT_STATE,
  beginCalculation,
  createCalcTracker,
  finishCalculation,
  invalidateCalculation,
  loadInitialAlgorithms,
  mergeFilePaths,
  parseFileOutcome,
  parseFilesOutcome,
  parseTextOutcome,
  removeFilePath,
} from './hashState';
import { writeStoredValue } from './storage';

export const HashProvider = ({ children }) => {
  const [algorithms, setAlgorithms] = useState(() => loadInitialAlgorithms());
  const [fileState, setFileState] = useState(INITIAL_FILE_STATE);
  const [fileProgress, setFileProgress] = useState(null);
  const [filesState, setFilesState] = useState(INITIAL_FILES_STATE);
  const [filesProgress, setFilesProgress] = useState(null);
  const [textState, setTextState] = useState(INITIAL_TEXT_STATE);
  const fileTrackerRef = useRef(createCalcTracker());
  const filesTrackerRef = useRef(createCalcTracker());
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

  const invalidateActiveFilesCalculation = useCallback(() => {
    const activeCalcId = invalidateCalculation(filesTrackerRef.current);
    if (activeCalcId !== null) {
      cancelFilesHash(activeCalcId).catch(() => {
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

  const addFilesPaths = useCallback(
    (incomingPaths) => {
      if (!Array.isArray(incomingPaths) || incomingPaths.length === 0) return;
      invalidateActiveFilesCalculation();
      setFilesProgress(null);
      setFilesState((prev) => ({
        ...prev,
        paths: mergeFilePaths(prev.paths, incomingPaths),
        results: null,
        stats: null,
        loading: false,
        cancelling: false,
        error: null,
      }));
    },
    [invalidateActiveFilesCalculation],
  );

  const removeFilesPath = useCallback(
    (targetPath) => {
      invalidateActiveFilesCalculation();
      setFilesProgress(null);
      setFilesState((prev) => {
        const nextPaths = removeFilePath(prev.paths, targetPath);
        const filteredResults = prev.results
          ? prev.results.filter((item) => item.path !== targetPath)
          : null;
        const nextResults = filteredResults && filteredResults.length > 0 ? filteredResults : null;
        return {
          ...prev,
          paths: nextPaths,
          results: nextResults,
          stats: null,
          loading: false,
          cancelling: false,
          error: null,
        };
      });
    },
    [invalidateActiveFilesCalculation],
  );

  const setFilesComparing = useCallback((comparing) => {
    setFilesState((prev) => ({ ...prev, comparing }));
  }, []);

  const setFilesCompareHash = useCallback((compareHash) => {
    setFilesState((prev) => ({ ...prev, compareHash }));
  }, []);

  const setFilesError = useCallback((error) => {
    setFilesState((prev) => ({ ...prev, error }));
  }, []);

  const clearFiles = useCallback(() => {
    invalidateActiveFilesCalculation();
    setFilesProgress(null);
    setFilesState(INITIAL_FILES_STATE);
  }, [invalidateActiveFilesCalculation]);

  const runFilesCalculation = useCallback(async () => {
    if (filesState.paths.length === 0 || !hasEnabledAlgorithms) return;
    const calcId = beginCalculation(filesTrackerRef.current);
    if (calcId === null) return;

    setFilesProgress({
      currentIndex: 0,
      totalFiles: filesState.paths.length,
      currentFilePath: filesState.paths[0],
      fileBytesProcessed: 0,
      fileTotalBytes: 0,
      filePercentage: 0,
      overallBytesProcessed: 0,
      overallTotalBytes: 0,
      overallPercentage: 0,
    });
    setFilesState((prev) => ({
      ...prev,
      results: null,
      stats: null,
      error: null,
      loading: true,
      cancelling: false,
    }));

    try {
      const outcome = await calculateFilesHash(
        filesState.paths,
        algorithms,
        (progress) => {
          if (filesTrackerRef.current.latestId !== calcId) return;
          setFilesProgress(progress);
        },
        calcId,
      );

      if (!finishCalculation(filesTrackerRef.current, calcId)) return;
      setFilesProgress(null);

      const parsed = parseFilesOutcome(outcome);
      if (parsed.cancelled) {
        setFilesState((prev) => ({
          ...prev,
          stats: null,
          loading: false,
          cancelling: false,
        }));
        return;
      }

      setFilesState((prev) => ({
        ...prev,
        results: parsed.results,
        stats: parsed.stats,
        loading: false,
        cancelling: false,
      }));
    } catch (error) {
      if (!finishCalculation(filesTrackerRef.current, calcId)) return;
      setFilesProgress(null);
      setFilesState((prev) => ({
        ...prev,
        stats: null,
        error: String(error),
        loading: false,
        cancelling: false,
      }));
    }
  }, [filesState.paths, algorithms, hasEnabledAlgorithms]);

  const cancelFilesCalculation = useCallback(() => {
    if (!filesTrackerRef.current.loading) return;
    const activeCalcId = filesTrackerRef.current.activeId;
    setFilesState((prev) => (prev.loading ? { ...prev, cancelling: true } : prev));
    cancelFilesHash(activeCalcId).catch(() => {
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
      addFilesPaths,
      removeFilesPath,
      setFilesComparing,
      setFilesCompareHash,
      setFilesError,
      clearFiles,
      cancelFilesCalculation,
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
      addFilesPaths,
      removeFilesPath,
      setFilesComparing,
      setFilesCompareHash,
      setFilesError,
      clearFiles,
      cancelFilesCalculation,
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

  const filesValue = useMemo(
    () => ({
      files: filesState,
      runFilesCalculation,
    }),
    [filesState, runFilesCalculation],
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
            <HashFilesContext.Provider value={filesValue}>
              <HashFilesProgressContext.Provider value={filesProgress}>
                <HashTextContext.Provider value={textValue}>{children}</HashTextContext.Provider>
              </HashFilesProgressContext.Provider>
            </HashFilesContext.Provider>
          </HashFileProgressContext.Provider>
        </HashFileContext.Provider>
      </HashAlgorithmsContext.Provider>
    </HashActionsContext.Provider>
  );
};
