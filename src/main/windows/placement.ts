// Where the main window was when it closed, so it opens there again: its
// size and spot (on whichever display), maximized or full screen. Pure.

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The main window as it closed. */
export interface Placement extends Rect {
  maximized?: boolean;
  fullScreen?: boolean;
}

/** How much of the window's top must show on a display to open there. */
const VISIBLE = { width: 120, height: 40 };

/**
 * The placement to open with, if its top still shows on one of the
 * displays (`workAreas`); else none, and the window opens on the main one.
 * Larger than every display: none either.
 */
export function restoredPlacement(
  kept: Placement | undefined,
  workAreas: readonly Rect[],
): Placement | undefined {
  if (!kept || kept.width <= 0 || kept.height <= 0) return undefined;
  const top = { ...kept, height: Math.min(kept.height, VISIBLE.height) };
  const shows = workAreas.some((area) => {
    const width =
      Math.min(top.x + top.width, area.x + area.width) -
      Math.max(top.x, area.x);
    const height =
      Math.min(top.y + top.height, area.y + area.height) -
      Math.max(top.y, area.y);
    return (
      width >= Math.min(VISIBLE.width, top.width) &&
      height >= Math.min(VISIBLE.height, top.height)
    );
  });
  return shows ? kept : undefined;
}
