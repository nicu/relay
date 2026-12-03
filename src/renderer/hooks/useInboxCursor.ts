import { createLocalStore, useLocalStore } from './localStore';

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
  /**
   * The item Inbox opened by itself (its first row): shown, but not read
   * until the user goes to it. Any other move of `current` clears it.
   */
  openedBySelf: string | null;
}

// One cursor per window, shared by the inbox list and its detail panel.
const cursor = createLocalStore<InboxCursor>({
  current: null,
  picked: new Set(),
  anchor: null,
  snoozeMenu: false,
  openedBySelf: null,
});

function set(next: Partial<InboxCursor>) {
  // Whoever moves the open item (a click, a key, a command, even onto the
  // same one) opens it themselves, unless they say otherwise.
  const self = 'current' in next ? { openedBySelf: null } : {};
  cursor.set({ ...cursor.get(), ...self, ...next });
}

/** Which inbox item is open and which are ticked, and a way to change it. */
export function useInboxCursor() {
  return [useLocalStore(cursor), set] as const;
}

/** Changes the cursor outside a component (restoring it at launch). */
export function setInboxCursor(next: Partial<InboxCursor>) {
  set(next);
}

/** The cursor now, outside a component (a tab's snapshot). */
export function readInboxCursor(): InboxCursor {
  return cursor.get();
}

/** Hears every change of the cursor (a tab's snapshot follows it). */
export const subscribeInboxCursor = (listener: () => void) =>
  cursor.subscribe(listener);
