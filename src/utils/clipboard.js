export const canReadClipboard = (clipboard = globalThis.navigator?.clipboard) =>
  typeof clipboard?.readText === 'function';

export const copyTextToClipboard = async (text, clipboard = globalThis.navigator?.clipboard) => {
  const value = text ?? '';
  if (!clipboard?.writeText) {
    throw new Error('Clipboard write is not available');
  }
  await clipboard.writeText(value);
  return value;
};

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

  return copyTextToClipboard(textToCopy, clipboard);
};

export const copySelectionOrValue = async (
  containerEl,
  fullValue,
  selection = typeof globalThis.getSelection === 'function' ? globalThis.getSelection() : null,
  clipboard = globalThis.navigator?.clipboard,
) => {
  let textToCopy = fullValue ?? '';
  const selectedText = selection?.toString?.() ?? '';
  if (
    selectedText &&
    containerEl &&
    typeof containerEl.contains === 'function' &&
    selection.anchorNode &&
    selection.focusNode &&
    containerEl.contains(selection.anchorNode) &&
    containerEl.contains(selection.focusNode)
  ) {
    textToCopy = selectedText;
  }

  return copyTextToClipboard(textToCopy, clipboard);
};

export const readClipboardText = async (clipboard = globalThis.navigator?.clipboard) => {
  if (!canReadClipboard(clipboard)) {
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
