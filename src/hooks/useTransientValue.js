import { useCallback, useEffect, useRef, useState } from 'react';
import { useMountedRef } from './useMountedRef';

export const useTransientValue = (durationMs = 1500) => {
  const [value, setValue] = useState(null);
  const timerRef = useRef(null);
  const mountedRef = useMountedRef();

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (mountedRef.current) {
      setValue(null);
    }
  }, [mountedRef]);

  const trigger = useCallback(
    (nextValue = true) => {
      if (!mountedRef.current) return;
      setValue(nextValue);
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
      }
      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        if (mountedRef.current) {
          setValue(null);
        }
      }, durationMs);
    },
    [durationMs, mountedRef],
  );

  useEffect(
    () => () => {
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    },
    [],
  );

  return [value, trigger, clear];
};
