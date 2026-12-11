import { useCallback, useEffect, useRef, useState } from 'react';
import { computeVirtualRange } from '../utils/virtualWindow';

export const useVirtualWindow = ({
  itemCount,
  itemHeight,
  defaultViewportHeight = 520,
  overscan = 6,
}) => {
  const containerRef = useRef(null);
  const rafRef = useRef(null);
  const itemHeightRef = useRef(itemHeight);
  const [windowState, setWindowState] = useState({
    rowOffset: 0,
    viewportHeight: defaultViewportHeight,
  });

  useEffect(() => {
    itemHeightRef.current = itemHeight;
  }, [itemHeight]);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;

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
    observer.observe(el);

    return () => {
      observer.disconnect();
    };
  }, []);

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
    const el = containerRef.current;
    if (!el || itemHeight <= 0) return;
    const totalHeight = itemCount * itemHeight;
    const maxScrollTop = Math.max(0, totalHeight - (el.clientHeight || defaultViewportHeight));
    if (el.scrollTop > maxScrollTop) {
      el.scrollTop = maxScrollTop;
    }
  }, [itemCount, itemHeight, defaultViewportHeight]);

  const handleScroll = useCallback(() => {
    if (rafRef.current !== null) return;
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = null;
      const el = containerRef.current;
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

  const range = computeVirtualRange({
    itemCount,
    itemHeight,
    scrollTop: windowState.rowOffset * itemHeight,
    viewportHeight: windowState.viewportHeight,
    overscan,
  });

  return {
    containerRef,
    handleScroll,
    ...range,
  };
};
