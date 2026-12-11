import { useCallback, useEffect, useState } from 'react';

/**
 * The width a flex row needs to show its children side by side: their
 * widths, the gaps between them and its side padding, whatever width the
 * row itself is given. Kept current as the children change size (the
 * traffic lights read, full screen, a font scale). The title bar's lead
 * column uses it so the sidebar is never narrower than its buttons.
 */
export function useContentWidth<T extends HTMLElement>() {
  const [width, setWidth] = useState(0);
  const [element, setElement] = useState<T | null>(null);

  useEffect(() => {
    if (!element) return;
    const measure = () => {
      const style = getComputedStyle(element);
      const children = [...element.children];
      const gap = parseFloat(style.columnGap) || 0;
      const total =
        children.reduce(
          (sum, child) => sum + child.getBoundingClientRect().width,
          0,
        ) +
        gap * Math.max(0, children.length - 1) +
        (parseFloat(style.paddingLeft) || 0) +
        (parseFloat(style.paddingRight) || 0);
      setWidth(Math.ceil(total));
    };
    const watch = new ResizeObserver(measure);
    for (const child of element.children) watch.observe(child);
    measure();
    return () => watch.disconnect();
  }, [element]);

  const ref = useCallback((node: T | null) => setElement(node), []);
  return { ref, width };
}
