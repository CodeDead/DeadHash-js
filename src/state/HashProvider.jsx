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
  parseFilesOutcome,
  parseSingleHashOutcome,
  resolveRetryAlgorithms,
} from './hashState';
import { writeStoredValue } from './storage';

const useRafProgress = (trackerRef) => {
  const [progress, setProgress] = useState(null);
  const rafRef = useRef(null);
  const pendingRef = useRef(null);

  const cancelPending = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    pendingRef.current = null;
  }, []);

  const schedule = useCallback(
    (nextProgress, calcId) => {
      pendingRef.current = { progress: nextProgress, calcId };
      if (rafRef.current !== null) return;
      rafRef.current = requestAnimationFrame(() => {
        rafRef.current = null;
        const pending = pendingRef.current;
        pendingRef.current = null;
        if (!pending || trackerRef.current.latestId !== pending.calcId) return;
        setProgress(pending.progress);
      });
    },
    [trackerRef],
  );

  const reset = useCallback(() => {
    cancelPending();
    setProgress(null);
  }, [cancelPending]);

  useEffect(() => cancelPending, [cancelPending]);

  return { progress, setProgress, schedule, cancelPending, reset };
};

const invalidateTracker = (trackerRef, cancelCommand) => {
  const activeCalcId = invalidateCalculation(trackerRef.current);
  if (activeCalcId !== null) {
    cancelCommand(activeCalcId).catch(() => {
      // Ignore if calculation already completed
    });
  }
};

const cancelActiveCalculation = (
  trackerRef,
  setState,
  cancelCommand,
  isActive = (prev) => prev.loading,
) => {
  if (!trackerRef.current.loading) return;
  const activeCalcId = trackerRef.current.activeId;
  setState((prev) => (isActive(prev) ? { ...prev, cancelling: true } : prev));
  cancelCommand(activeCalcId).catch(() => {
    // Ignore if calculation already completed
  });
};

const createInitialFilesProgress = (totalFiles, currentFilePath = '') => ({
  currentIndex: 0,
  totalFiles,
  currentFilePath,
  fileBytesProcessed: 0,
  fileTotalBytes: 0,
  filePercentage: 0,
  overallBytesProcessed: 0,
  overallTotalBytes: 0,
  overallPercentage: 0,
});

const hasAnyEnabledAlgorithm = (algorithms) => Object.values(algorithms).some(Boolean);

const updateField = (setState, field, value) => {
  setState((prev) => (prev[field] === value ? prev : { ...prev, [field]: value }));
};

const runSingleCalculation = async ({ trackerRef, setState, invokeHash, onStart, onFinish }) => {
  const calcId = beginCalculation(trackerRef.current);
  if (calcId === null) return;

  onStart?.();
  setState((prev) => ({
    ...prev,
    hashes: null,
    stats: null,
    error: null,
    loading: true,
    cancelling: false,
  }));

  try {
    const outcome = await invokeHash(calcId);
    if (!finishCalculation(trackerRef.current, calcId)) return;
    onFinish?.();

    const parsed = parseSingleHashOutcome(outcome);
    if (parsed.cancelled) {
      setState((prev) => ({ ...prev, stats: null, loading: false, cancelling: false }));
      return;
    }

    setState((prev) => ({
      ...prev,
      hashes: parsed.hashes,
      stats: parsed.stats,
      loading: false,
      cancelling: false,
    }));
  } catch (error) {
    if (!finishCalculation(trackerRef.current, calcId)) return;
    onFinish?.();
    setState((prev) => ({
      ...prev,
      stats: null,
      error: String(error),
      loading: false,
      cancelling: false,
    }));
  }
};

export const HashProvider = ({ children }) => {
  const [algorithms, setAlgorithms] = useState(() => loadInitialAlgorithms());
  const [fileState, setFileState] = useState(INITIAL_FILE_STATE);
  const [filesState, setFilesState] = useState(INITIAL_FILES_STATE);
  const [textState, setTextState] = useState(INITIAL_TEXT_STATE);
  const fileTrackerRef = useRef(createCalcTracker());
  const filesTrackerRef = useRef(createCalcTracker());
  const filesResolvingTrackerRef = useRef(createResolvingTracker());
  const textTrackerRef = useRef(createCalcTracker());
  const {
    progress: fileProgress,
    setProgress: setFileProgress,
    schedule: scheduleFileProgress,
    cancelPending: cancelPendingFileProgress,
    reset: resetFileProgress,
  } = useRafProgress(fileTrackerRef);
  const {
    progress: filesProgress,
    setProgress: setFilesProgress,
    schedule: scheduleFilesProgress,
    cancelPending: cancelPendingFilesProgress,
    reset: resetFilesProgress,
  } = useRafProgress(filesTrackerRef);
  const algorithmsRef = useRef(algorithms);
  const fileStateRef = useRef(fileState);
  const filesStateRef = useRef(filesState);
  const textStateRef = useRef(textState);

  useEffect(() => {
    algorithmsRef.current = algorithms;
  }, [algorithms]);

  useEffect(() => {
    fileStateRef.current = fileState;
  }, [fileState]);

  useEffect(() => {
    filesStateRef.current = filesState;
  }, [filesState]);

  useEffect(() => {
    textStateRef.current = textState;
  }, [textState]);

  useEffect(() => {
    resetHashCalculations().catch(() => {
      // Ignore outside Tauri runtime
    });
  }, []);

  const hasEnabledAlgorithms = useMemo(() => hasAnyEnabledAlgorithm(algorithms), [algorithms]);

  const setAlgorithmEnabled = useCallback((key, enabled) => {
    if (!Object.hasOwn(DEFAULT_ALGORITHM_OPTIONS, key)) return;
    const normalized = Boolean(enabled);
    if (algorithmsRef.current[key] === normalized) return;
    algorithmsRef.current = { ...algorithmsRef.current, [key]: normalized };
    writeStoredValue(key, normalized);
    setAlgorithms((prev) => (prev[key] === normalized ? prev : { ...prev, [key]: normalized }));
  }, []);

  const setAlgorithmsBulk = useCallback((updates) => {
    if (!updates || typeof updates !== 'object') return;
    const changedEntries = [];
    const nextSnapshot = { ...algorithmsRef.current };
    for (const [key, value] of Object.entries(updates)) {
      if (!Object.hasOwn(DEFAULT_ALGORITHM_OPTIONS, key)) continue;
      const normalized = Boolean(value);
      if (nextSnapshot[key] !== normalized) {
        nextSnapshot[key] = normalized;
        changedEntries.push([key, normalized]);
        writeStoredValue(key, normalized);
      }
    }
    if (changedEntries.length === 0) return;

    algorithmsRef.current = nextSnapshot;
    setAlgorithms((prev) => {
      let stateChanged = false;
      const next = { ...prev };
      for (const [key, normalized] of changedEntries) {
        if (prev[key] !== normalized) {
          stateChanged = true;
          next[key] = normalized;
        }
      }
      return stateChanged ? next : prev;
    });
  }, []);

  const resetAlgorithms = useCallback(() => {
    const nextSnapshot = { ...DEFAULT_ALGORITHM_OPTIONS };
    algorithmsRef.current = nextSnapshot;
    Object.entries(nextSnapshot).forEach(([key, value]) => {
      writeStoredValue(key, value);
    });
    setAlgorithms(nextSnapshot);
  }, []);

  const setFilePath = useCallback(
    (path) => {
      invalidateTracker(fileTrackerRef, cancelFileHash);
      resetFileProgress();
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
    [resetFileProgress],
  );

  const setFileComparing = useCallback((comparing) => {
    updateField(setFileState, 'comparing', comparing);
  }, []);

  const setFileCompareHash = useCallback((compareHash) => {
    updateField(setFileState, 'compareHash', compareHash);
  }, []);

  const setFileError = useCallback((error) => {
    updateField(setFileState, 'error', error);
  }, []);

  const clearFile = useCallback(() => {
    invalidateTracker(fileTrackerRef, cancelFileHash);
    resetFileProgress();
    setFileState(INITIAL_FILE_STATE);
  }, [resetFileProgress]);

  const runFileCalculation = useCallback(async () => {
    const filePath = fileStateRef.current.path;
    const snapshotAlgorithms = { ...algorithmsRef.current };
    if (!filePath || !hasAnyEnabledAlgorithm(snapshotAlgorithms)) return;

    await runSingleCalculation({
      trackerRef: fileTrackerRef,
      setState: setFileState,
      onStart: () => {
        cancelPendingFileProgress();
        setFileProgress({ bytesProcessed: 0, totalBytes: 0, percentage: 0 });
      },
      onFinish: resetFileProgress,
      invokeHash: (calcId) =>
        calculateFileHash(
          filePath,
          snapshotAlgorithms,
          (progress) => {
            if (fileTrackerRef.current.latestId !== calcId) return;
            scheduleFileProgress(progress, calcId);
          },
          calcId,
        ),
    });
  }, [cancelPendingFileProgress, setFileProgress, scheduleFileProgress, resetFileProgress]);

  const cancelFileCalculation = useCallback(() => {
    cancelActiveCalculation(fileTrackerRef, setFileState, cancelFileHash);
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

  const runFilesOperation = useCallback(
    async ({
      filePaths,
      targetAlgorithms,
      initialProgress,
      onStart,
      onCancelled,
      onCompleted,
      onError,
    }) => {
      const calcId = beginCalculation(filesTrackerRef.current);
      if (calcId === null) return;

      cancelPendingFilesProgress();
      setFilesProgress(initialProgress);
      onStart();

      try {
        const outcome = await calculateFilesHash(
          filePaths,
          targetAlgorithms,
          (progress) => {
            if (filesTrackerRef.current.latestId !== calcId) return;
            scheduleFilesProgress(progress, calcId);
          },
          calcId,
        );
        if (!finishCalculation(filesTrackerRef.current, calcId)) return;
        resetFilesProgress();

        const parsed = parseFilesOutcome(outcome);
        if (parsed.cancelled) {
          onCancelled();
          return;
        }
        onCompleted(parsed);
      } catch (error) {
        if (!finishCalculation(filesTrackerRef.current, calcId)) return;
        resetFilesProgress();
        onError(String(error));
      }
    },
    [cancelPendingFilesProgress, setFilesProgress, scheduleFilesProgress, resetFilesProgress],
  );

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
      if (!retryAlgorithms || !hasAnyEnabledAlgorithm(retryAlgorithms)) return;

      await runFilesOperation({
        filePaths: [targetPath],
        targetAlgorithms: retryAlgorithms,
        initialProgress: createInitialFilesProgress(1, targetPath),
        onStart: () => {
          setFilesState((prev) => ({
            ...prev,
            retryingPath: targetPath,
            cancelling: false,
            error: null,
          }));
        },
        onCancelled: () => {
          setFilesState((prev) => ({ ...prev, retryingPath: null, cancelling: false }));
        },
        onCompleted: (parsed) => {
          if (!parsed.results?.length) {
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
        },
        onError: (errorMessage) => {
          setFilesState((prev) => ({
            ...prev,
            retryingPath: null,
            cancelling: false,
            error: errorMessage,
          }));
        },
      });
    },
    [runFilesOperation],
  );

  const setFilesComparing = useCallback((comparing) => {
    updateField(setFilesState, 'comparing', comparing);
  }, []);

  const setFilesCompareHash = useCallback((compareHash) => {
    updateField(setFilesState, 'compareHash', compareHash);
  }, []);

  const setFilesError = useCallback((error) => {
    updateField(setFilesState, 'error', error);
  }, []);

  const clearFiles = useCallback(() => {
    if (isResolvingActive(filesResolvingTrackerRef.current)) return;
    invalidateTracker(filesTrackerRef, cancelFilesHash);
    resetFilesProgress();
    setFilesState(INITIAL_FILES_STATE);
  }, [resetFilesProgress]);

  const runFilesCalculation = useCallback(async () => {
    const filePaths = filesStateRef.current.paths;
    const snapshotAlgorithms = { ...algorithmsRef.current };
    if (
      filePaths.length === 0 ||
      !hasAnyEnabledAlgorithm(snapshotAlgorithms) ||
      isResolvingActive(filesResolvingTrackerRef.current)
    ) {
      return;
    }

    await runFilesOperation({
      filePaths,
      targetAlgorithms: snapshotAlgorithms,
      initialProgress: createInitialFilesProgress(filePaths.length),
      onStart: () => {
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
      },
      onCancelled: () => {
        setFilesState((prev) => ({
          ...prev,
          stats: null,
          calculatedAlgorithms: null,
          loading: false,
          cancelling: false,
        }));
      },
      onCompleted: (parsed) => {
        setFilesState((prev) => ({
          ...prev,
          results: parsed.results,
          stats: parsed.stats,
          calculatedAlgorithms: hasCompletedHashRows(parsed.results) ? snapshotAlgorithms : null,
          loading: false,
          cancelling: false,
        }));
      },
      onError: (errorMessage) => {
        setFilesState((prev) => ({
          ...prev,
          stats: null,
          calculatedAlgorithms: null,
          error: errorMessage,
          loading: false,
          cancelling: false,
        }));
      },
    });
  }, [runFilesOperation]);

  const cancelFilesCalculation = useCallback(() => {
    cancelActiveCalculation(
      filesTrackerRef,
      setFilesState,
      cancelFilesHash,
      (prev) => prev.loading || Boolean(prev.retryingPath),
    );
  }, []);

  const setTextInput = useCallback((input) => {
    if (!textTrackerRef.current.loading && textStateRef.current.input === input) return;
    invalidateTracker(textTrackerRef, cancelTextHash);
    setTextState((prev) => ({
      ...prev,
      input,
      hashes: null,
      stats: null,
      error: null,
      loading: false,
      cancelling: false,
    }));
  }, []);

  const setTextComparing = useCallback((comparing) => {
    updateField(setTextState, 'comparing', comparing);
  }, []);

  const setTextCompareHash = useCallback((compareHash) => {
    updateField(setTextState, 'compareHash', compareHash);
  }, []);

  const setTextError = useCallback((error) => {
    updateField(setTextState, 'error', error);
  }, []);

  const clearText = useCallback(() => {
    invalidateTracker(textTrackerRef, cancelTextHash);
    setTextState(INITIAL_TEXT_STATE);
  }, []);

  const runTextCalculation = useCallback(async () => {
    const snapshotAlgorithms = { ...algorithmsRef.current };
    if (!hasAnyEnabledAlgorithm(snapshotAlgorithms)) return;
    const textInput = textStateRef.current.input;

    await runSingleCalculation({
      trackerRef: textTrackerRef,
      setState: setTextState,
      invokeHash: (calcId) => calculateTextHash(textInput, snapshotAlgorithms, calcId),
    });
  }, []);

  const cancelTextCalculation = useCallback(() => {
    cancelActiveCalculation(textTrackerRef, setTextState, cancelTextHash);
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
      runFileCalculation,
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
      runFilesCalculation,
      cancelFilesCalculation,
      setTextInput,
      setTextComparing,
      setTextCompareHash,
      setTextError,
      clearText,
      runTextCalculation,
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
      runFileCalculation,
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
      runFilesCalculation,
      cancelFilesCalculation,
      setTextInput,
      setTextComparing,
      setTextCompareHash,
      setTextError,
      clearText,
      runTextCalculation,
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
          <HashFileContext.Provider value={fileState}>
            <HashFileProgressContext.Provider value={fileProgress}>
              <HashFilesContext.Provider value={filesState}>
                <HashFilesProgressContext.Provider value={filesProgress}>
                  <HashTextContext.Provider value={textState}>{children}</HashTextContext.Provider>
                </HashFilesProgressContext.Provider>
              </HashFilesContext.Provider>
            </HashFileProgressContext.Provider>
          </HashFileContext.Provider>
        </HashLoadingStatusContext.Provider>
      </HashAlgorithmsContext.Provider>
    </HashActionsContext.Provider>
  );
};
