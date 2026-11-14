import type { HandoverEdit } from '../view-models/handover';
import { createLocalStore, useLocalStore } from './localStore';

// One per window, shared by My work's notice, its panel and the commands:
// the cards' edits until they're posted, and how often the pane was asked
// for (`handover.prepare`).
const edits = createLocalStore<Readonly<Record<string, HandoverEdit>>>({});
const asked = createLocalStore(0);

/** The Handover pane's edits, and a setter for one card's. */
export function useHandoverEdits() {
  const value = useLocalStore(edits);
  const edit = (key: string, change: HandoverEdit) =>
    edits.set({ ...edits.get(), [key]: { ...edits.get()[key], ...change } });
  return [value, edit] as const;
}

/** Forgets every edit: posted, or started over. */
export const clearHandoverEdits = () => edits.set({});

/** Asks My work for its Handover pane (`handover.prepare`). */
export const askForHandover = () => asked.set(asked.get() + 1);

/** How often the Handover pane was asked for: a change shows it. */
export const useHandoverAsked = () => useLocalStore(asked);

let answered = 0;

/**
 * Whether My work still owes an ask its panel (it opens the panel once per
 * ask, when it shows); answers it.
 */
export function takeHandoverAsk() {
  const now = asked.get();
  if (now <= answered) return false;
  answered = now;
  return true;
}
