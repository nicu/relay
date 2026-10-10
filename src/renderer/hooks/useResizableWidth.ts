import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { usePersistentState } from './usePersistentState';

const KEY_STEP = 16;

interface Options {
  /** Storage key; the width persists per key. */
  key: string;
  /** Width when never resized, and what double-click resets to. */
  fallback: number;
  min: number;
  max: number;
  /** The handle sits on the region's left edge: dragging left widens it. */
  edge: 'left' | 'right';
}

/**
 * A region width the user drags, nudges with arrow keys, or resets with a
 * double-click. Stores only an override, so a changed default still applies
 * to anyone who never resized.
 */
export function useResizableWidth({ key, fallback, min, max, edge }: Options) {
  const [stored, setStored] = usePersistentState<number | null>(key, null);
  const [dragging, setDragging] = useState(false);
  const start = useRef({ x: 0, width: 0 });

  const clamp = (value: number) => Math.min(max, Math.max(min, value));
  const width = clamp(stored ?? fallback);
  const sign = edge === 'left' ? -1 : 1;

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    start.current = { x: event.clientX, width };
    setDragging(true);
    const onMove = (move: globalThis.PointerEvent) => {
      const delta = (move.clientX - start.current.x) * sign;
      setStored(clamp(start.current.width + delta));
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
      setDragging(false);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? KEY_STEP * 4 : KEY_STEP;
    const next =
      event.key === 'ArrowLeft'
        ? width - step * sign
        : event.key === 'ArrowRight'
          ? width + step * sign
          : event.key === 'Home'
            ? min
            : event.key === 'End'
              ? max
              : undefined;
    if (next === undefined) return;
    event.preventDefault();
    setStored(clamp(next));
  };

  return {
    width,
    handle: {
      value: width,
      min,
      max,
      active: dragging,
      onPointerDown,
      onKeyDown,
      onDoubleClick: () => setStored(null),
    },
  };
}
