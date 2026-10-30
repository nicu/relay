import { flushSync } from 'react-dom';

/**
 * Hands a key press to the shown page's focusable view (`data-page-keys`,
 * the one holding the selection among a board's columns), which runs it
 * from its own key handler and keeps focus, as if it had been clicked. A
 * key it doesn't use leaves focus where it was. True when a view took it.
 */
export function forwardToPage(event: KeyboardEvent) {
  const main = document.querySelector('main');
  const view =
    main?.querySelector<HTMLElement>(
      '[data-page-keys]:has([aria-selected="true"])',
    ) ?? main?.querySelector<HTMLElement>('[data-page-keys]');
  if (!view) return false;
  event.preventDefault();
  const from = document.activeElement;
  // Rendered first: focusing puts the view's cursor on its selection.
  flushSync(() => view.focus({ preventScroll: true }));
  const unused = view.dispatchEvent(new KeyboardEvent('keydown', event));
  if (unused) {
    view.blur();
    if (from instanceof HTMLElement) from.focus({ preventScroll: true });
  }
  return true;
}
