/** A pointer position, in window coordinates. */
export interface Point {
  x: number;
  y: number;
}

/** An open submenu's box, in window coordinates. */
export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** Room above and below the submenu's near edge the pointer may aim at. */
const SLACK = 8;

const cross = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);

/** `point` in the triangle `a b c` (on its edges counts). */
const inTriangle = (point: Point, a: Point, b: Point, c: Point) => {
  const d1 = cross(a, b, point);
  const d2 = cross(b, c, point);
  const d3 = cross(c, a, point);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
};

/** `point` inside `box`. */
export const inBox = (point: Point, box: Box) =>
  point.x >= box.left &&
  point.x <= box.right &&
  point.y >= box.top &&
  point.y <= box.bottom;

/**
 * The pointer, moving from `from` to `to`, is heading for the open submenu
 * in `submenu`: `to` lies in the triangle between `from` and the submenu's
 * near edge (the "safe triangle"), so the rows it crosses on the way keep
 * that submenu open. Standing still isn't heading anywhere.
 */
export function headingToSubmenu(from: Point, to: Point, submenu: Box) {
  if (from.x === to.x && from.y === to.y) return false;
  // The near edge: the submenu's left one when it opened to the right.
  const right = submenu.left >= from.x;
  const near = right ? submenu.left : submenu.right;
  if (right ? to.x > near : to.x < near) return false;
  return inTriangle(
    to,
    from,
    { x: near, y: submenu.top - SLACK },
    { x: near, y: submenu.bottom + SLACK },
  );
}
