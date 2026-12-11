import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DEFAULT_ALGORITHM_OPTIONS } from '../constants/algorithms';
import {
  calculateFileHash,
  calculateFilesHash,
  calculateTextHash,
  cancelFileHash,
  cancelFilesHash,
  cancelTextHash,
  resetHashCalculations,
  resolveInputPaths,
} from '../services/tauri';
import {
  HashActionsContext,
  HashAlgorithmsContext,
  HashFileContext,
  HashFileProgressContext,
  HashFilesContext,
  HashFilesProgressContext,
  HashLoadingStatusContext,
  HashTextContext,
} from './hashContext';
import {
  INITIAL_FILES_STATE,
  INITIAL_FILE_STATE,
  INITIAL_TEXT_STATE,
  applyFilesPathRemoval,
  applyFilesPathsAddition,
  beginCalculation,
  beginResolving,
  computeFilesBatchStats,
  createCalcTracker,
  createResolvingTracker,
  endResolving,
  finishCalculation,
  hasCompletedHashRows,
  invalidateCalculation,
  isResolvingActive,
  loadInitialAlgorithms,
  parseFileOutcome,
  parseFilesOutcome,
  parseTextOutcome,
  resolveRetryAlgorithms,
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
  const filesResolvingTrackerRef = useRef(createResolvingTracker());
  const textTrackerRef = useRef(createCalcTracker());
  const fileProgressRafRef = useRef(null);
  const pendingFileProgressRef = useRef(null);
  const filesProgressRafRef = useRef(null);
  const pendingFilesProgressRef = useRef(null);
  const algorithmsRef = useRef(algorithms);
  const filesStateRef = useRef(filesState);

  useEffect(() => {
    algorithmsRef.current = algorithms;
  }, [algorithms]);

  useEffect(() => {
    filesStateRef.current = filesState;
  }, [filesState]);

  const cancelPendingFileProgress = useCallback(() => {
    if (fileProgressRafRef.current !== null) {
      cancelAnimationFrame(fileProgressRafRef.current);
      fileProgressRafRef.current = null;
    }
    pendingFileProgressRef.current = null;
  }, []);

  const scheduleFileProgress = useCallback((progress, calcId) => {
    pendingFileProgressRef.current = { progress, calcId };
    if (fileProgressRafRef.current !== null) return;
    fileProgressRafRef.current = requestAnimationFrame(() => {
      fileProgressRafRef.current = null;
      const pending = pendingFileProgressRef.current;
      pendingFileProgressRef.current = null;
      if (!pending || fileTrackerRef.current.latestId !== pending.calcId) return;
      setFileProgress(pending.progress);
    });
  }, []);

  const cancelPendingFilesProgress = useCallback(() => {
    if (filesProgressRafRef.current !== null) {
      cancelAnimationFrame(filesProgressRafRef.current);
      filesProgressRafRef.current = null;
    }
    pendingFilesProgressRef.current = null;
  }, []);

  const scheduleFilesProgress = useCallback((progress, calcId) => {
    pendingFilesProgressRef.current = { progress, calcId };
    if (filesProgressRafRef.current !== null) return;
    filesProgressRafRef.current = requestAnimationFrame(() => {
      filesProgressRafRef.current = null;
      const pending = pendingFilesProgressRef.current;
      pendingFilesProgressRef.current = null;
      if (!pending || filesTrackerRef.current.latestId !== pending.calcId) return;
      setFilesProgress(pending.progress);
    });
  }, []);

  useEffect(() => {
    resetHashCalculations().catch(() => {
      // Ignore outside Tauri runtime
    });
    return () => {
      cancelPendingFileProgress();
      cancelPendingFilesProgress();
    };
  }, [cancelPendingFileProgress, cancelPendingFilesProgress]);

  const hasEnabledAlgorithms = useMemo(() => Object.values(algorithms).some(Boolean), [algorithms]);

  const setAlgorithmEnabled = useCallback((key, enabled) => {
    writeStoredValue(key, enabled);
    setAlgorithms((prev) => ({ ...prev, [key]: enabled }));
  }, []);

  const setAlgorithmsBulk = useCallback((updates) => {
    if (!updates || typeof updates !== 'object') return;
    const validEntries = Object.entries(updates).filter(([key]) =>
      Object.hasOwn(DEFAULT_ALGORITHM_OPTIONS, key),
    );
    if (validEntries.length === 0) return;
    validEntries.forEach(([key, value]) => {
      writeStoredValue(key, Boolean(value));
    });
    setAlgorithms((prev) => {
      const next = { ...prev };
      for (const [key, value] of validEntries) {
        next[key] = Boolean(value);
      }
      return next;
    });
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
      cancelPendingFileProgress();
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
    [invalidateActiveFileCalculation, cancelPendingFileProgress],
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
    cancelPendingFileProgress();
    setFileProgress(null);
    setFileState(INITIAL_FILE_STATE);
  }, [invalidateActiveFileCalculation, cancelPendingFileProgress]);

  const runFileCalculation = useCallback(async () => {
    if (!fileState.path || !hasEnabledAlgorithms) return;
    const calcId = beginCalculation(fileTrackerRef.current);
    if (calcId === null) return;

    cancelPendingFileProgress();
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
          scheduleFileProgress(progress, calcId);
        },
        calcId,
      );

      if (!finishCalculation(fileTrackerRef.current, calcId)) return;
      cancelPendingFileProgress();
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
      cancelPendingFileProgress();
      setFileProgress(null);
      setFileState((prev) => ({
        ...prev,
        stats: null,
        error: String(error),
        loading: false,
        cancelling: false,
      }));
    }
  }, [
    fileState.path,
    algorithms,
    hasEnabledAlgorithms,
    cancelPendingFileProgress,
    scheduleFileProgress,
  ]);

  const cancelFileCalculation = useCallback(() => {
    if (!fileTrackerRef.current.loading) return;
    const activeCalcId = fileTrackerRef.current.activeId;
    setFileState((prev) => (prev.loading ? { ...prev, cancelling: true } : prev));
    cancelFileHash(activeCalcId).catch(() => {
      // Ignore if calculation already completed
    });
  }, []);

  const beginFilesResolving = useCallback(() => {
    if (beginResolving(filesResolvingTrackerRef.current)) {
      setFilesState((prev) => (prev.resolving ? prev : { ...prev, resolving: true }));
    }
  }, []);

  const endFilesResolving = useCallback(() => {
    if (endResolving(filesResolvingTrackerRef.current)) {
      setFilesState((prev) => (prev.resolving ? { ...prev, resolving: false } : prev));
    }
  }, []);

  const addFilesPaths = useCallback((incomingPaths) => {
    if (!Array.isArray(incomingPaths) || incomingPaths.length === 0) return false;
    if (filesTrackerRef.current.loading || isResolvingActive(filesResolvingTrackerRef.current)) {
      return false;
    }
    setFilesState((prev) => {
      const { changed, state } = applyFilesPathsAddition(prev, incomingPaths);
      return changed ? state : prev;
    });
    return true;
  }, []);

  const addFilesFromFolders = useCallback(
    async (folders) => {
      if (!Array.isArray(folders) || folders.length === 0) return;
      if (filesTrackerRef.current.loading || isResolvingActive(filesResolvingTrackerRef.current)) {
        return;
      }
      beginFilesResolving();
      setFilesState((prev) => (prev.error ? { ...prev, error: null } : prev));
      try {
        const resolved = await resolveInputPaths(folders, true);
        const expanded = Array.isArray(resolved?.files) ? resolved.files : [];
        if (expanded.length > 0 && !filesTrackerRef.current.loading) {
          setFilesState((prev) => {
            const { changed, state } = applyFilesPathsAddition(prev, expanded);
            return changed ? state : prev;
          });
        }
      } catch (error) {
        setFilesState((prev) => ({ ...prev, error: String(error) }));
      } finally {
        endFilesResolving();
      }
    },
    [beginFilesResolving, endFilesResolving],
  );

  const removeFilesPath = useCallback((targetPath) => {
    if (filesTrackerRef.current.loading || isResolvingActive(filesResolvingTrackerRef.current)) {
      return;
    }
    setFilesState((prev) => applyFilesPathRemoval(prev, targetPath));
  }, []);

  const retryFilesPath = useCallback(
    async (targetPath) => {
      if (
        !targetPath ||
        filesTrackerRef.current.loading ||
        isResolvingActive(filesResolvingTrackerRef.current)
      ) {
        return;
      }
      const retryAlgorithms = resolveRetryAlgorithms(
        filesStateRef.current.results,
        filesStateRef.current.calculatedAlgorithms,
        algorithmsRef.current,
      );
      if (!retryAlgorithms || !Object.values(retryAlgorithms).some(Boolean)) return;

      const calcId = beginCalculation(filesTrackerRef.current);
      if (calcId === null) return;

      cancelPendingFilesProgress();
      setFilesProgress({
        currentIndex: 0,
        totalFiles: 1,
        currentFilePath: targetPath,
        fileBytesProcessed: 0,
        fileTotalBytes: 0,
        filePercentage: 0,
        overallBytesProcessed: 0,
        overallTotalBytes: 0,
        overallPercentage: 0,
      });
      setFilesState((prev) => ({
        ...prev,
        retryingPath: targetPath,
        cancelling: false,
        error: null,
      }));

      try {
        const outcome = await calculateFilesHash(
          [targetPath],
          retryAlgorithms,
          (progress) => {
            if (filesTrackerRef.current.latestId !== calcId) return;
            scheduleFilesProgress(progress, calcId);
          },
          calcId,
        );
        if (!finishCalculation(filesTrackerRef.current, calcId)) return;
        cancelPendingFilesProgress();
        setFilesProgress(null);

        const parsed = parseFilesOutcome(outcome);
        if (parsed.cancelled || !parsed.results?.length) {
          setFilesState((prev) => ({ ...prev, retryingPath: null, cancelling: false }));
          return;
        }

        const updatedItem = parsed.results[0];
        setFilesState((prev) => {
          if (!prev.results) return { ...prev, retryingPath: null, cancelling: false };
          const nextResults = prev.results.map((item) =>
            item.path === targetPath ? updatedItem : item,
          );
          const nextCalculatedAlgorithms = hasCompletedHashRows([updatedItem])
            ? { ...retryAlgorithms }
            : prev.calculatedAlgorithms;
          return {
            ...prev,
            results: nextResults,
            stats: computeFilesBatchStats(nextResults),
            calculatedAlgorithms: nextCalculatedAlgorithms,
            retryingPath: null,
            cancelling: false,
          };
        });
      } catch (error) {
        if (!finishCalculation(filesTrackerRef.current, calcId)) return;
        cancelPendingFilesProgress();
        setFilesProgress(null);
        setFilesState((prev) => ({
          ...prev,
          retryingPath: null,
          cancelling: false,
          error: String(error),
        }));
      }
    },
    [cancelPendingFilesProgress, scheduleFilesProgress],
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
    if (isResolvingActive(filesResolvingTrackerRef.current)) return;
    invalidateActiveFilesCalculation();
    cancelPendingFilesProgress();
    setFilesProgress(null);
    setFilesState(INITIAL_FILES_STATE);
  }, [invalidateActiveFilesCalculation, cancelPendingFilesProgress]);

  const runFilesCalculation = useCallback(async () => {
    if (
      filesState.paths.length === 0 ||
      !hasEnabledAlgorithms ||
      isResolvingActive(filesResolvingTrackerRef.current)
    ) {
      return;
    }
    const calcId = beginCalculation(filesTrackerRef.current);
    if (calcId === null) return;

    const snapshotAlgorithms = { ...algorithms };

    cancelPendingFilesProgress();
    setFilesProgress({
      currentIndex: 0,
      totalFiles: filesState.paths.length,
      currentFilePath: '',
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
      calculatedAlgorithms: null,
      error: null,
      loading: true,
      cancelling: false,
      retryingPath: null,
    }));

    try {
      const outcome = await calculateFilesHash(
        filesState.paths,
        snapshotAlgorithms,
        (progress) => {
          if (filesTrackerRef.current.latestId !== calcId) return;
          scheduleFilesProgress(progress, calcId);
        },
        calcId,
      );

      if (!finishCalculation(filesTrackerRef.current, calcId)) return;
      cancelPendingFilesProgress();
      setFilesProgress(null);

      const parsed = parseFilesOutcome(outcome);
      if (parsed.cancelled) {
        setFilesState((prev) => ({
          ...prev,
          stats: null,
          calculatedAlgorithms: null,
          loading: false,
          cancelling: false,
        }));
        return;
      }

      setFilesState((prev) => ({
        ...prev,
        results: parsed.results,
        stats: parsed.stats,
        calculatedAlgorithms: hasCompletedHashRows(parsed.results) ? snapshotAlgorithms : null,
        loading: false,
        cancelling: false,
      }));
    } catch (error) {
      if (!finishCalculation(filesTrackerRef.current, calcId)) return;
      cancelPendingFilesProgress();
      setFilesProgress(null);
      setFilesState((prev) => ({
        ...prev,
        stats: null,
        calculatedAlgorithms: null,
        error: String(error),
        loading: false,
        cancelling: false,
      }));
    }
  }, [
    filesState.paths,
    algorithms,
    hasEnabledAlgorithms,
    cancelPendingFilesProgress,
    scheduleFilesProgress,
  ]);

  const cancelFilesCalculation = useCallback(() => {
    if (!filesTrackerRef.current.loading) return;
    const activeCalcId = filesTrackerRef.current.activeId;
    setFilesState((prev) =>
      prev.loading || prev.retryingPath ? { ...prev, cancelling: true } : prev,
    );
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
        stats: null,
        error: null,
        loading: false,
        cancelling: false,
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

    setTextState((prev) => ({
      ...prev,
      hashes: null,
      stats: null,
      error: null,
      loading: true,
      cancelling: false,
    }));
    try {
      const outcome = await calculateTextHash(textState.input, algorithms, calcId);
      if (!finishCalculation(textTrackerRef.current, calcId)) return;

      const parsed = parseTextOutcome(outcome);
      if (parsed.cancelled) {
        setTextState((prev) => ({ ...prev, stats: null, loading: false, cancelling: false }));
        return;
      }

      setTextState((prev) => ({
        ...prev,
        hashes: parsed.hashes,
        stats: parsed.stats,
        loading: false,
        cancelling: false,
      }));
    } catch (error) {
      if (!finishCalculation(textTrackerRef.current, calcId)) return;
      setTextState((prev) => ({
        ...prev,
        stats: null,
        error: String(error),
        loading: false,
        cancelling: false,
      }));
    }
  }, [textState.input, algorithms, hasEnabledAlgorithms]);

  const cancelTextCalculation = useCallback(() => {
    if (!textTrackerRef.current.loading) return;
    const activeCalcId = textTrackerRef.current.activeId;
    setTextState((prev) => (prev.loading ? { ...prev, cancelling: true } : prev));
    cancelTextHash(activeCalcId).catch(() => {
      // Ignore if calculation already completed
    });
  }, []);

  const actionsValue = useMemo(
    () => ({
      setAlgorithmEnabled,
      setAlgorithmsBulk,
      resetAlgorithms,
      setFilePath,
      setFileComparing,
      setFileCompareHash,
      setFileError,
      clearFile,
      cancelFileCalculation,
      addFilesPaths,
      addFilesFromFolders,
      beginFilesResolving,
      endFilesResolving,
      removeFilesPath,
      retryFilesPath,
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
      cancelTextCalculation,
    }),
    [
      setAlgorithmEnabled,
      setAlgorithmsBulk,
      resetAlgorithms,
      setFilePath,
      setFileComparing,
      setFileCompareHash,
      setFileError,
      clearFile,
      cancelFileCalculation,
      addFilesPaths,
      addFilesFromFolders,
      beginFilesResolving,
      endFilesResolving,
      removeFilesPath,
      retryFilesPath,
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
      cancelTextCalculation,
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

  const loadingStatusValue = useMemo(
    () => ({
      fileLoading: fileState.loading,
      filesLoading: filesState.loading || Boolean(filesState.retryingPath) || filesState.resolving,
      textLoading: textState.loading,
    }),
    [
      fileState.loading,
      filesState.loading,
      filesState.retryingPath,
      filesState.resolving,
      textState.loading,
    ],
  );

  return (
    <HashActionsContext.Provider value={actionsValue}>
      <HashAlgorithmsContext.Provider value={algorithmsValue}>
        <HashLoadingStatusContext.Provider value={loadingStatusValue}>
          <HashFileContext.Provider value={fileValue}>
            <HashFileProgressContext.Provider value={fileProgress}>
              <HashFilesContext.Provider value={filesValue}>
                <HashFilesProgressContext.Provider value={filesProgress}>
                  <HashTextContext.Provider value={textValue}>{children}</HashTextContext.Provider>
                </HashFilesProgressContext.Provider>
              </HashFilesContext.Provider>
            </HashFileProgressContext.Provider>
          </HashFileContext.Provider>
        </HashLoadingStatusContext.Provider>
      </HashAlgorithmsContext.Provider>
    </HashActionsContext.Provider>
  );
};
