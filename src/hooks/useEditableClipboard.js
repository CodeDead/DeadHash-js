import { useCallback, useEffect, useRef } from 'react';
import { copyFromInputOrValue, mergePastedText, readClipboardText } from '../utils/clipboard';
import { useMountedRef } from './useMountedRef';

export const useEditableClipboard = ({ inputRef, value, onChange, onError, disabled = false }) => {
  const mountedRef = useMountedRef();
  const disabledRef = useRef(disabled);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  const onErrorRef = useRef(onError);

  useEffect(() => {
    disabledRef.current = disabled;
    valueRef.current = value;
    onChangeRef.current = onChange;
    onErrorRef.current = onError;
  }, [disabled, value, onChange, onError]);

  const handleCopy = useCallback(() => {
    copyFromInputOrValue(inputRef.current, inputRef.current?.value ?? valueRef.current).catch(
      (error) => {
        if (mountedRef.current) onErrorRef.current?.(String(error));
      },
    );
  }, [inputRef, mountedRef]);

  const handlePaste = useCallback(
    (context) => {
      if (disabledRef.current) return;
      const wasFocused =
        typeof context?.wasFocused === 'boolean'
          ? context.wasFocused
          : typeof document !== 'undefined' && document.activeElement === inputRef.current;

      readClipboardText()
        .then((clipboardText) => {
          if (!mountedRef.current || disabledRef.current) return;
          const currentValue = inputRef.current?.value ?? valueRef.current;
          onChangeRef.current(
            mergePastedText(inputRef.current, currentValue, clipboardText, wasFocused),
          );
        })
        .catch((error) => {
          if (mountedRef.current) onErrorRef.current?.(String(error));
        });
    },
    [inputRef, mountedRef],
  );

  return {
    onCopy: value ? handleCopy : undefined,
    onPaste: disabled ? undefined : handlePaste,
  };
};
