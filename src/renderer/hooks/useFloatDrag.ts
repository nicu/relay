import type { PointerEvent } from 'react';
import { createLocalStore, useLocalStore } from './localStore';

/** How far the floating chat was dragged from its corner; per window. */
const offset = createLocalStore({ x: 0, y: 0 });

/**
 * The floating chat dragged by its header: its offset from its corner,
 * kept inside the window, and the press that starts a drag.
 */
export function useFloatDrag() {
  const shown = useLocalStore(offset);
  const onDragStart = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0) return;
    event.preventDefault();
    const handle = event.currentTarget;
    handle.setPointerCapture(event.pointerId);
    const start = { x: event.clientX, y: event.clientY, from: offset.get() };
    // Kept inside the area it floats over: how far it can go each way.
    const float = handle.closest('section');
    const area = float?.parentElement;
    const at = float?.getBoundingClientRect();
    const room = area?.getBoundingClientRect();
    const clamp = (value: number, low: number, high: number) =>
      Math.min(high, Math.max(low, value));
    const onMove = (move: globalThis.PointerEvent) => {
      const x = start.from.x + move.clientX - start.x;
      const y = start.from.y + move.clientY - start.y;
      if (!at || !room) {
        offset.set({ x, y });
        return;
      }
      offset.set({
        x: clamp(
          x,
          start.from.x - (at.left - room.left),
          start.from.x + (room.right - at.right),
        ),
        y: clamp(
          y,
          start.from.y - (at.top - room.top),
          start.from.y + (room.bottom - at.bottom),
        ),
      });
    };
    const onUp = () => {
      handle.removeEventListener('pointermove', onMove);
      handle.removeEventListener('pointerup', onUp);
      handle.removeEventListener('pointercancel', onUp);
    };
    handle.addEventListener('pointermove', onMove);
    handle.addEventListener('pointerup', onUp);
    handle.addEventListener('pointercancel', onUp);
  };
  return { offset: shown, onDragStart };
}
