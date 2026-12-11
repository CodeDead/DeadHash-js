export const computeVirtualRange = ({
  itemCount,
  itemHeight,
  scrollTop = 0,
  viewportHeight = 0,
  overscan = 6,
}) => {
  if (
    !Number.isFinite(itemCount) ||
    itemCount <= 0 ||
    !Number.isFinite(itemHeight) ||
    itemHeight <= 0
  ) {
    return {
      startIndex: 0,
      endIndex: 0,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
      totalHeight: 0,
    };
  }

  const totalHeight = itemCount * itemHeight;
  const safeViewport = Math.max(Number.isFinite(viewportHeight) ? viewportHeight : 0, itemHeight);
  const safeOverscan = Math.max(0, Math.floor(Number.isFinite(overscan) ? overscan : 0));
  const maxScrollTop = Math.max(0, totalHeight - safeViewport);
  const clampedScrollTop = Math.min(
    Math.max(0, Number.isFinite(scrollTop) ? scrollTop : 0),
    maxScrollTop,
  );

  const visibleStart = Math.floor(clampedScrollTop / itemHeight);
  const visibleEnd = Math.ceil((clampedScrollTop + safeViewport) / itemHeight);

  const startIndex = Math.max(0, visibleStart - safeOverscan);
  const endIndex = Math.min(itemCount, visibleEnd + safeOverscan);

  return {
    startIndex,
    endIndex,
    topSpacerHeight: startIndex * itemHeight,
    bottomSpacerHeight: Math.max(0, (itemCount - endIndex) * itemHeight),
    totalHeight,
  };
};
