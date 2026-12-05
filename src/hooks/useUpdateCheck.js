import { useCallback, useEffect, useRef, useState } from 'react';
import { checkForAppUpdates } from '../services/updater';

export const useUpdateCheck = () => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const loadingRef = useRef(false);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const checkUpdates = useCallback(async () => {
    if (loadingRef.current) return;

    loadingRef.current = true;
    setLoading(true);
    setResult(null);
    setError(null);

    try {
      const update = await checkForAppUpdates();
      if (mountedRef.current) setResult(update);
    } catch (err) {
      if (mountedRef.current) setError(String(err));
    } finally {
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
