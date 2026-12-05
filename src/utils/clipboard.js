export const copyFromInputOrValue = async (inputEl, fullValue) => {
  let textToCopy = fullValue ?? '';
  if (
    inputEl &&
    typeof inputEl.selectionStart === 'number' &&
    typeof inputEl.selectionEnd === 'number' &&
    inputEl.selectionStart !== inputEl.selectionEnd
  ) {
    textToCopy = inputEl.value.slice(inputEl.selectionStart, inputEl.selectionEnd);
  }

  if (!navigator.clipboard?.writeText) {
    throw new Error('Clipboard write is not available');
  }
  await navigator.clipboard.writeText(textToCopy);
};

export const readClipboardText = async () => {
  if (!navigator.clipboard?.readText) {
    throw new Error('Clipboard read is not available');
  }
  return navigator.clipboard.readText();
};

export const mergePastedText = (inputEl, currentValue, pastedText) => {
  if (
    inputEl &&
    document.activeElement === inputEl &&
    typeof inputEl.selectionStart === 'number' &&
    typeof inputEl.selectionEnd === 'number'
  ) {
    const start = inputEl.selectionStart;
    const end = inputEl.selectionEnd;
    return `${currentValue.slice(0, start)}${pastedText}${currentValue.slice(end)}`;
  }
  return pastedText;
};
