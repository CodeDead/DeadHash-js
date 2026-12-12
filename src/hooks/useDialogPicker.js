import { useCallback, useEffect, useRef } from 'react';
import { useMountedRef } from './useMountedRef';

export const useDialogPicker = ({ disabled = false, onError }) => {
  const selectingRef = useRef(false);
  const disabledRef = useRef(disabled);
  const onErrorRef = useRef(onError);
  const mountedRef = useMountedRef();

  useEffect(() => {
    disabledRef.current = disabled;
    onErrorRef.current = onError;
  }, [disabled, onError]);

  return useCallback(
    async (openDialog, onSelected) => {
      if (disabledRef.current || selectingRef.current) return;
      selectingRef.current = true;
      try {
        const selected = await openDialog();
        if (mountedRef.current && !disabledRef.current) {
          await onSelected(selected);
        }
      } catch (error) {
        if (mountedRef.current) onErrorRef.current?.(String(error));
      } finally {
        selectingRef.current = false;
      }
    },
    [mountedRef],
  );
};
