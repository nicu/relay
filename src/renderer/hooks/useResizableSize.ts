import { useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { usePersistentState } from './usePersistentState';

const KEY_STEP = 16;

type Edge = 'left' | 'right' | 'top' | 'bottom';

interface Options<Fallback extends number | null> {
  /** Storage key; the size persists per key. */
  key: string;
  /**
   * Size when never resized, and what double-click resets to. `null`: the
   * region's own size, read with `measure` when a drag or nudge starts.
   */
  fallback: Fallback;
  measure?: () => number;
  min: number;
  max: number;
  /** The handle sits on the region's left (top) edge: dragging left (up) grows it. */
  edge: Edge;
}

/**
 * A region width or height the user drags, nudges with arrow keys, or resets
 * with a double-click. Stores only an override, so a changed default still
 * applies to anyone who never resized.
 */
export function useResizableSize<Fallback extends number | null>({
  key,
  fallback,
  measure,
  min,
  max,
  edge,
}: Options<Fallback>) {
  const [stored, setStored] = usePersistentState<number | null>(key, null);
  const [dragging, setDragging] = useState(false);
  const start = useRef({ at: 0, size: 0 });

  const clamp = (value: number) => Math.min(max, Math.max(min, value));
  const size = (
    stored !== null ? clamp(stored) : fallback === null ? null : clamp(fallback)
  ) as Fallback extends null ? number | null : number;
  const current = () => size ?? clamp(measure?.() ?? min);
  const vertical = edge === 'top' || edge === 'bottom';
  const sign = edge === 'left' || edge === 'top' ? -1 : 1;
  const [less, more] = vertical
    ? ['ArrowUp', 'ArrowDown']
    : ['ArrowLeft', 'ArrowRight'];

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    start.current = {
      at: vertical ? event.clientY : event.clientX,
      size: current(),
    };
    setDragging(true);
    const onMove = (move: globalThis.PointerEvent) => {
      const at = vertical ? move.clientY : move.clientX;
      setStored(clamp(start.current.size + (at - start.current.at) * sign));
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
      event.key === less
        ? current() - step * sign
        : event.key === more
          ? current() + step * sign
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
    size,
    handle: {
      orientation: vertical ? ('horizontal' as const) : ('vertical' as const),
      value: size ?? min,
      min,
      max,
      active: dragging,
      onPointerDown,
      onKeyDown,
      onDoubleClick: () => setStored(null),
    },
  };
}
