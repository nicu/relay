// Where a menu opens from an element. Shared by the primitives that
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

/**
 * Where a menu typed for in a field goes (`/` or `@` in a composer): under
 * the caret's line, or over it when there's no room below; the focused
 * field's edge when the caret has no box (an empty line). A point, not the
 * field, so a press back in the field dismisses it.
 */
export function caretAnchor(): (MenuPoint & { top: number }) | undefined {
  const selection = window.getSelection();
  if (selection && selection.rangeCount > 0) {
    const rect = selection.getRangeAt(0).getBoundingClientRect();
    if (rect.height > 0)
      return { x: rect.left, y: rect.bottom + GAP, top: rect.top - GAP };
  }
  const focused = document.activeElement;
  if (!(focused instanceof HTMLElement) || focused === document.body) return;
  const rect = focused.getBoundingClientRect();
  return { x: rect.left, y: rect.bottom + GAP, top: rect.top - GAP };
}

/** Whether a key press asks for the focused element's menu (Menu key or ⇧F10). */
export function isMenuKey(event: { key: string; shiftKey: boolean }) {
  return event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10');
}
