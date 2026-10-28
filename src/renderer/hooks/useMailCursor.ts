import { createLocalStore, useLocalStore } from './localStore';

/** The Mail page's open thread (its side panel shows it), one per window. */
export interface MailCursor {
  current: string | null;
}

const cursor = createLocalStore<MailCursor>({ current: null });

/** Which thread is open on the Mail page, and a way to change it. */
export function useMailCursor() {
  return [useLocalStore(cursor), setMailCursor] as const;
}

/** Changes the cursor outside the page (`mail.openThread`). */
export function setMailCursor(next: Partial<MailCursor>) {
  cursor.set({ ...cursor.get(), ...next });
}
