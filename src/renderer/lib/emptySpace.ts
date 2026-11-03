// Where a press on a list's region lands: on its empty space (under the
// rows, cards or columns), or on something that keeps the selection.

/** Rows, cards, pinned headers, controls and floats: a press is about them. */
const SOMETHING = [
  '[data-virtual-key]',
  '[data-virtual-sticky]',
  '[role="option"]',
  '[role="treeitem"]',
  '[role="button"]',
  '[role="menuitem"]',
  '[role="dialog"]',
  '[popover]',
  '[contenteditable="true"]',
  'button',
  'a',
  'input',
  'textarea',
  'select',
].join(', ');

export interface RegionPress {
  button: number;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
  clientX: number;
  clientY: number;
  target: EventTarget | null;
}

/** Whether a press is on the element's scroll bar, not its content. */
function onScrollBar(element: Element, { clientX, clientY }: RegionPress) {
  const rect = element.getBoundingClientRect();
  const x = clientX - rect.left - element.clientLeft;
  const y = clientY - rect.top - element.clientTop;
  return (
    (element.scrollHeight > element.clientHeight && x >= element.clientWidth) ||
    (element.scrollWidth > element.clientWidth && y >= element.clientHeight)
  );
}

/**
 * Whether a press lands on empty space: a plain primary press on none of
 * the rows, cards, headers or controls, nor a scroll bar. ⇧ and ⌘ keep the
 * selection, as Finder's empty space does.
 */
export function isEmptySpacePress(press: RegionPress) {
  if (press.button !== 0) return false;
  if (press.shiftKey || press.metaKey || press.ctrlKey || press.altKey) {
    return false;
  }
  const { target } = press;
  if (!(target instanceof Element) || target.closest(SOMETHING)) return false;
  return !onScrollBar(target, press);
}
