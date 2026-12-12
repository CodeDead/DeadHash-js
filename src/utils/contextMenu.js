export const getContextMenuPosition = (event, fallbackEl = event.currentTarget) => {
  let x = event.clientX;
  let y = event.clientY;
  if (x === 0 && y === 0 && typeof fallbackEl?.getBoundingClientRect === 'function') {
    const rect = fallbackEl.getBoundingClientRect();
    x = Math.round(rect.left + Math.min(rect.width / 2, 24));
    y = Math.round(rect.top + Math.min(rect.height / 2, 24));
  }
  return { x, y };
};

export const isContextMenuTargetFocused = (
  containerEl,
  activeElement = typeof document !== 'undefined' ? document.activeElement : null,
) =>
  Boolean(
    activeElement &&
    typeof containerEl?.contains === 'function' &&
    containerEl.contains(activeElement),
  );
