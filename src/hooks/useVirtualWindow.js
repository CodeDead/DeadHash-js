import { useCallback, useEffect, useRef, useState } from 'react';
import { computeVirtualRange } from '../utils/virtualWindow';

export const useVirtualWindow = ({
  itemCount,
  itemHeight,
  defaultViewportHeight = 520,
  overscan = 6,
}) => {
  const containerNodeRef = useRef(null);
  const [containerEl, setContainerEl] = useState(null);
  const rafRef = useRef(null);
  const itemHeightRef = useRef(itemHeight);
  const [windowState, setWindowState] = useState({
    rowOffset: 0,
    viewportHeight: defaultViewportHeight,
  });

  useEffect(() => {
    itemHeightRef.current = itemHeight;
  }, [itemHeight]);

  const scheduleScrollSync = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const el = containerNodeRef.current;
      if (!el) return;
      const height = itemHeightRef.current;
      const nextRowOffset = height > 0 ? Math.floor(el.scrollTop / height) : 0;
      const nextViewport = el.clientHeight > 0 ? Math.round(el.clientHeight) : null;
      setWindowState((prev) => {
        const viewportHeight = nextViewport ?? prev.viewportHeight;
        if (prev.rowOffset === nextRowOffset && prev.viewportHeight === viewportHeight) {
          return prev;
        }
        return { rowOffset: nextRowOffset, viewportHeight };
      });
    });
  }, []);

  const containerRef = useCallback(
    (node) => {
      containerNodeRef.current = node;
      setContainerEl(node);
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      if (!node) {
        setWindowState((prev) =>
          prev.rowOffset === 0 && prev.viewportHeight === defaultViewportHeight
            ? prev
            : { rowOffset: 0, viewportHeight: defaultViewportHeight },
        );
        return;
      }
      const height = itemHeightRef.current;
      const nextRowOffset = height > 0 ? Math.floor(node.scrollTop / height) : 0;
      const nextViewport =
        node.clientHeight > 0 ? Math.round(node.clientHeight) : defaultViewportHeight;
      setWindowState((prev) =>
        prev.rowOffset === nextRowOffset && prev.viewportHeight === nextViewport
          ? prev
          : { rowOffset: nextRowOffset, viewportHeight: nextViewport },
      );
    },
    [defaultViewportHeight],
  );

  useEffect(() => {
    if (!containerEl || typeof ResizeObserver === 'undefined') return undefined;

    const updateHeight = (height) => {
      const nextHeight = Math.round(height);
      if (nextHeight <= 0) return;
      setWindowState((prev) =>
        prev.viewportHeight === nextHeight ? prev : { ...prev, viewportHeight: nextHeight },
      );
    };

    const observer = new ResizeObserver((entries) => {
      for (const entry of entries) {
        updateHeight(entry.contentRect.height);
      }
    });
    observer.observe(containerEl);

    return () => {
      observer.disconnect();
    };
  }, [containerEl]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    const el = containerNodeRef.current;
    if (!containerEl || !el || itemHeight <= 0) return;
    const maxScrollTop =
      el.clientHeight > 0
        ? Math.max(0, el.scrollHeight - el.clientHeight)
        : Math.max(0, itemCount * itemHeight - defaultViewportHeight);
    if (el.scrollTop > maxScrollTop) {
      el.scrollTop = maxScrollTop;
    }
    scheduleScrollSync();
  }, [containerEl, itemCount, itemHeight, defaultViewportHeight, scheduleScrollSync]);

  const scrollToTop = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    const el = containerNodeRef.current;
    if (el && el.scrollTop !== 0) {
      el.scrollTop = 0;
    }
    setWindowState((prev) => (prev.rowOffset === 0 ? prev : { ...prev, rowOffset: 0 }));
  }, []);

  const handleScroll = scheduleScrollSync;

  const range = computeVirtualRange({
    itemCount,
    itemHeight,
    scrollTop: windowState.rowOffset * itemHeight,
    viewportHeight: Math.max(windowState.viewportHeight, defaultViewportHeight),
    overscan,
  });

  return {
    containerRef,
    handleScroll,
    scrollToTop,
    ...range,
  };
};
