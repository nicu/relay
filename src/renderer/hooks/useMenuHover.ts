import { useEffect, useRef } from 'react';
import {
  headingToSubmenu,
  inBox,
  type Box,
  type Point,
} from '../view-models/menuHover';

/** Heading for the open submenu, a row waits this long, again while it moves on. */
const HOVER_DELAY = 150;

/** Pointer positions kept: the heading is read from the oldest to the newest. */
const TRAIL = 3;

/**
 * When the pointer resting on a row may change the open submenu: at once,
 * unless the pointer is heading for the open one (inside the triangle between
 * where it was and that submenu's near edge), crossing rows on the way. Then
 * it waits a moment, and keeps waiting while it carries on that way; once in
 * the submenu, the change is dropped. `submenu` is the open one's box.
 */
export function useMenuHover(submenu: () => Box | undefined) {
  const hover = useRef<ReturnType<typeof setTimeout>>(undefined);
  const trail = useRef<Point[]>([]);
  const box = useRef(submenu);
  box.current = submenu;

  useEffect(() => {
    const onMove = (event: MouseEvent) => {
      trail.current = [
        ...trail.current.slice(1 - TRAIL),
        { x: event.clientX, y: event.clientY },
      ];
    };
    window.addEventListener('mousemove', onMove, true);
    return () => {
      window.removeEventListener('mousemove', onMove, true);
      clearTimeout(hover.current);
    };
  }, []);

  const now = () => trail.current.at(-1);

  // Waits while the pointer keeps heading for the submenu from `from`.
  const wait = (from: Point, change: () => void) => {
    hover.current = setTimeout(() => {
      const open = box.current();
      const to = now();
      if (!open || !to) return change();
      if (inBox(to, open)) return;
      if (headingToSubmenu(from, to, open)) wait(to, change);
      else change();
    }, HOVER_DELAY);
  };

  return (change: () => void) => {
    clearTimeout(hover.current);
    const open = box.current();
    const from = trail.current[0];
    const to = now();
    if (open && from && to && headingToSubmenu(from, to, open))
      wait(to, change);
    else change();
  };
}
