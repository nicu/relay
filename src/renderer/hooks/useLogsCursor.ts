import { createLocalStore, useLocalStore } from './localStore';

/** The Logs page's open entry (its side panel shows it), one per window. */
export interface LogsCursor {
  current: number | null;
}

const cursor = createLocalStore<LogsCursor>({ current: null });

/** Which entry is open on the Logs page, and a way to change it. */
export function useLogsCursor() {
  return [useLocalStore(cursor), setLogsCursor] as const;
}

export function setLogsCursor(next: Partial<LogsCursor>) {
  cursor.set({ ...cursor.get(), ...next });
}
