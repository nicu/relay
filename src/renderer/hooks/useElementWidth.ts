import { useLayoutEffect, useState, type RefObject } from 'react';

/**
 * The element's current width in px, following resizes. Takes a ref, or the
 * element itself (from a callback ref) when it can mount and remount later.
 */
export function useElementWidth(
  target: RefObject<HTMLElement | null> | HTMLElement | null,
) {
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const element = target instanceof HTMLElement ? target : target?.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setWidth(element.clientWidth));
    observer.observe(element);
    setWidth(element.clientWidth);
    return () => observer.disconnect();
  }, [target]);
  return width;
}
