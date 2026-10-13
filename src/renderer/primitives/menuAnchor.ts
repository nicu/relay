// Where a native menu opens from an element. Shared by the primitives that
// drop menus and by `hooks/useContextMenu`.

/** A point in window coordinates. */
export type MenuPoint = { x: number; y: number };

/** Space between an element and the menu dropped under it. */
const GAP = 4;

/** Where a menu dropped from an element goes: under its left edge. */
export function menuAnchor(element: Element): MenuPoint {
  const rect = element.getBoundingClientRect();
  return { x: rect.left, y: rect.bottom + GAP };
}

/** Whether a key press asks for the focused element's menu (Menu key or ⇧F10). */
export function isMenuKey(event: { key: string; shiftKey: boolean }) {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
}
