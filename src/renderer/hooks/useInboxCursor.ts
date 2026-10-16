import { useSyncExternalStore } from 'react';

/**
 * Three separate things, the way Linear does it:
 * - the keyboard cursor (owned by the list, drawn as focus / hover),
 * - `current`, the open item the detail panel shows,
 * - `picked`, items ticked for a bulk action.
 * Opening an item never ticks it, and ticking never opens.
 */
export interface InboxCursor {
  /** The item the detail panel shows. */
  current: string | null;
  /** Ticked items (bulk actions apply to them). Picking = `picked.size > 0`. */
  picked: ReadonlySet<string>;
  /** The last ticked item, where Shift-click and Shift+arrows extend from. */
  anchor: string | null;
  /** The snooze menu is open on the detail panel. */
  snoozeMenu: boolean;
}

// One cursor per window, shared by the inbox list and its detail panel.
let cursor: InboxCursor = {
  current: null,
  picked: new Set(),
  anchor: null,
  snoozeMenu: false,
};
const listeners = new Set<() => void>();

function set(next: Partial<InboxCursor>) {
  cursor = { ...cursor, ...next };
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Which inbox item is open and which are ticked, and a way to change it. */
export function useInboxCursor() {
  const value = useSyncExternalStore(subscribe, () => cursor);
  return [value, set] as const;
}

/** Changes the cursor outside a component (restoring it at launch). */
export function setInboxCursor(next: Partial<InboxCursor>) {
  set(next);
}
