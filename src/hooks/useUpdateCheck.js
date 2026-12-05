import { useCallback, useEffect, useRef, useState } from 'react';
import { checkForAppUpdates } from '../services/updater';

export const useUpdateCheck = () => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const loadingRef = useRef(false);
  const mountedRef = useRef(true);
  const controllerRef = useRef(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.abort();
      controllerRef.current = null;
    };
  }, []);

  const checkUpdates = useCallback(async () => {
    if (loadingRef.current) return;

    const controller = new AbortController();
    controllerRef.current = controller;
    loadingRef.current = true;
    setLoading(true);
    setResult(null);
    setError(null);

    try {
      const update = await checkForAppUpdates({ signal: controller.signal });
      if (mountedRef.current && !controller.signal.aborted) {
        setResult(update);
      }
    } catch (err) {
      if (mountedRef.current && !controller.signal.aborted) {
        setError(String(err));
      }
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
      loadingRef.current = false;
      if (mountedRef.current) setLoading(false);
    }
  }, []);

  const clearResult = useCallback(() => setResult(null), []);
  const clearError = useCallback(() => setError(null), []);

  return {
    loading,
    result,
    error,
    checkUpdates,
    clearResult,
    clearError,
    setError,
  };
};
