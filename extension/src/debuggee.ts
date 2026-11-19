// One debugger session per tab, shared (docs/plans/browser-bridge.md):
// Chrome lets one client attach to a tab, so a recording and the
// screenshots taken while it runs hold the same session, and it's let go
// when the last of them is done.

const held = new Map<number, number>();
const attaching = new Map<number, Promise<void>>();
const detachListeners: ((tabId: number, reason: string) => void)[] = [];

const messageOf = (error: unknown) =>
  error instanceof Error ? error.message : String(error);

async function attach(tabId: number) {
  try {
    await chrome.debugger.attach({ tabId }, '1.3');
  } catch (error) {
    throw new Error(
      /attached/i.test(messageOf(error))
        ? 'DevTools (or another debugger) is open on this tab: close it first.'
        : `Chrome didn’t let Relay use this tab: ${messageOf(error)}`,
    );
  }
}

/** Holds the tab's debugger session, attaching it if no one holds it yet. */
export async function acquire(tabId: number) {
  const pending = attaching.get(tabId);
  if (pending) await pending;
  else if (!held.has(tabId)) {
    const attached = attach(tabId);
    attaching.set(tabId, attached);
    try {
      await attached;
    } finally {
      attaching.delete(tabId);
    }
  }
  held.set(tabId, (held.get(tabId) ?? 0) + 1);
}

/** Lets the session go; the last to let go detaches it. */
export async function release(tabId: number) {
  const count = (held.get(tabId) ?? 1) - 1;
  if (count > 0) {
    held.set(tabId, count);
    return;
  }
  held.delete(tabId);
  await chrome.debugger.detach({ tabId }).catch(() => undefined);
}

/** Runs `run` while holding the tab's session. */
export async function holding<T>(tabId: number, run: () => Promise<T>) {
  await acquire(tabId);
  try {
    return await run();
  } finally {
    await release(tabId);
  }
}

/** Told when Chrome ends a session itself (its bar's Cancel, the tab closed). */
export function onDetached(listener: (tabId: number, reason: string) => void) {
  detachListeners.push(listener);
}

chrome.debugger.onDetach.addListener((source, reason) => {
  if (source.tabId === undefined) return;
  held.delete(source.tabId);
  for (const listener of detachListeners) listener(source.tabId, reason);
});
