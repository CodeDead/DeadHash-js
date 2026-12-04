import { useCallback, useState } from 'react';
import { checkForAppUpdates } from '../services/updater';

export const useUpdateCheck = () => {
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);

  const checkUpdates = useCallback(async () => {
    if (loading) return;

    setLoading(true);
    setResult(null);
    setError(null);

    try {
      const update = await checkForAppUpdates();
      setResult(update);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  }, [loading]);

  const clearResult = useCallback(() => setResult(null), []);
  const clearError = useCallback(() => setError(null), []);

  return {
    loading,
    result,
    error,
    checkUpdates,
    clearResult,
    clearError,
  };
};
