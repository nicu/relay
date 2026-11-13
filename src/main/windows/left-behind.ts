// Pages left behind by an account switch (docs/plans/multi-account.md ›
// Switching in place). A switch closes the shown account, opens the next and
// reloads every window, but until a window's page is replaced it still runs
// on what it read from the account before: the next account's stores reach
// it, and what it does in answer (its shown tab "closed", so it opens one on
// the "Open to" page) would land in the next account. So from the switch
// until a window's page has reloaded, main drops its commands and writes.

/** What a window's page needs here: Electron's `webContents`. */
interface Page {
  once(event: 'did-navigate', listener: () => void): unknown;
  isDestroyed(): boolean;
}

const left = new WeakSet<object>();

/** From now until its page reloads, `page`'s commands and writes are dropped. */
export function leaveBehind(page: Page) {
  if (page.isDestroyed() || left.has(page)) return;
  left.add(page);
  // The reloaded document is the next account's own.
  page.once('did-navigate', () => void left.delete(page));
}

/** Whether `page` was left behind by a switch and hasn't reloaded yet. */
export function isLeftBehind(page: object) {
  return left.has(page);
}
