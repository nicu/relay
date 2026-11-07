// Where a floating panel that stays put goes when it changes size or the
// window does: where it was, moved only as far as it takes to stay inside
// the window (`Floating`).

export interface FloatingSpot {
  left: number;
  top: number;
  /** Set when it's taller than the room it has: it scrolls. */
  maxHeight?: number;
}

/**
 * `kept`, the spot it was first placed at, for a panel of `size` in a window
 * of `room`, `edge` from its edges.
 */
export function keptSpot(
  kept: { left: number; top: number },
  size: { width: number; height: number },
  room: { w: number; h: number },
  edge: number,
): FloatingSpot {
  const left = Math.max(edge, Math.min(kept.left, room.w - edge - size.width));
  const top = Math.max(edge, Math.min(kept.top, room.h - edge - size.height));
  const fits = size.height <= room.h - edge - top;
  return fits
    ? { left, top }
    : { left, top, maxHeight: Math.max(0, room.h - edge - top) };
}
