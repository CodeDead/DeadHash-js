import { useCallback, useEffect, useRef } from 'react';
import { useMountedRef } from './useMountedRef';

export const useExternalOpener = (openFn, onError) => {
  const openingRef = useRef(false);
  const mountedRef = useMountedRef();
  const openFnRef = useRef(openFn);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    openFnRef.current = openFn;
    onErrorRef.current = onError;
  }, [openFn, onError]);

  return useCallback(
    async (...args) => {
      if (openingRef.current) return;
      openingRef.current = true;
      try {
        await openFnRef.current(...args);
      } catch (error) {
        if (mountedRef.current) onErrorRef.current?.(String(error));
      } finally {
        openingRef.current = false;
      }
    },
    [mountedRef],
  );
};
