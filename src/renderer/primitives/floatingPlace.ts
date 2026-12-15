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
 * of `room`, `edge` from its edges. One that opened upwards (`bottom`: a
 * menu over the row it's for) keeps its bottom there, so typing to narrow
 * it shrinks it towards its row, not away from it.
 */
export function keptSpot(
  kept: { left: number; top: number; bottom?: number },
  size: { width: number; height: number },
  room: { w: number; h: number },
  edge: number,
): FloatingSpot {
  const left = Math.max(edge, Math.min(kept.left, room.w - edge - size.width));
  const wanted =
    kept.bottom === undefined ? kept.top : kept.bottom - size.height;
  const top = Math.max(edge, Math.min(wanted, room.h - edge - size.height));
  const fits = size.height <= room.h - edge - top;
  return fits
    ? { left, top }
    : { left, top, maxHeight: Math.max(0, room.h - edge - top) };
}

/**
 * Where a tooltip goes for an anchor at `rect`: centred under it, `gap`
 * below, or over it when there's no room below; slid sideways to stay
 * `edge` inside the window.
 */
export function tooltipSpot(
  rect: { left: number; top: number; right: number; bottom: number },
  size: { width: number; height: number },
  room: { w: number; h: number },
  gap: number,
  edge: number,
): { left: number; top: number } {
  const centre = (rect.left + rect.right) / 2;
  const left = Math.round(
    Math.max(
      edge,
      Math.min(centre - size.width / 2, room.w - edge - size.width),
    ),
  );
  const below = rect.bottom + gap;
  const fitsBelow = below + size.height <= room.h - edge;
  const above = rect.top - gap - size.height;
  const top = fitsBelow || above < edge ? below : above;
  return { left, top: Math.round(Math.max(edge, top)) };
}
