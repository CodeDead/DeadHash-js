export const copyFromInputOrValue = async (
  inputEl,
  fullValue,
  clipboard = globalThis.navigator?.clipboard,
) => {
  let textToCopy = fullValue ?? '';
  if (
    inputEl &&
    typeof inputEl.selectionStart === 'number' &&
    typeof inputEl.selectionEnd === 'number' &&
    inputEl.selectionStart !== inputEl.selectionEnd
  ) {
    textToCopy = inputEl.value.slice(inputEl.selectionStart, inputEl.selectionEnd);
  }

  if (!clipboard?.writeText) {
    throw new Error('Clipboard write is not available');
  }
  await clipboard.writeText(textToCopy);
  return textToCopy;
};

export const readClipboardText = async (clipboard = globalThis.navigator?.clipboard) => {
  if (!clipboard?.readText) {
    throw new Error('Clipboard read is not available');
  }
  return clipboard.readText();
};

export const mergePastedText = (
  inputEl,
  currentValue,
  pastedText,
  isFocused = typeof document !== 'undefined' && document.activeElement === inputEl,
) => {
  const baseValue = currentValue ?? '';
  const inserted = pastedText ?? '';
  if (
    inputEl &&
    isFocused &&
    typeof inputEl.selectionStart === 'number' &&
    typeof inputEl.selectionEnd === 'number'
  ) {
    const start = inputEl.selectionStart;
    const end = inputEl.selectionEnd;
    return `${baseValue.slice(0, start)}${inserted}${baseValue.slice(end)}`;
  }
  return inserted;
};
