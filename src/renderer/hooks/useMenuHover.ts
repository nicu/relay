import { useEffect, useRef } from 'react';

/** Heading sideways while a submenu is open, a row swaps it after this long. */
const HOVER_DELAY = 120;

/**
 * When the pointer resting on a row may change the open submenu: at once,
 * unless the pointer is heading sideways towards the open one, crossing rows
 * on the way; then it waits a moment, and keeps waiting while it moves on.
 */
export function useMenuHover(submenuOpen: boolean) {
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined);
  const heading = useRef(false);
  useEffect(() => {
    let last: { x: number; y: number } | null = null;
    const onMove = (event: MouseEvent) => {
      if (last) {
        const dx = Math.abs(event.clientX - last.x);
        const dy = Math.abs(event.clientY - last.y);
        heading.current = dx > dy;
      }
      last = { x: event.clientX, y: event.clientY };
    };
    window.addEventListener('mousemove', onMove, true);
    return () => {
      window.removeEventListener('mousemove', onMove, true);
      clearTimeout(hover.current);
    };
  }, []);

  return (change: () => void) => {
    clearTimeout(hover.current);
    if (submenuOpen && heading.current)
      hover.current = setTimeout(change, HOVER_DELAY);
    else change();
  };
}
