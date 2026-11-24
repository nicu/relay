import { isoDate } from '../../shared/calendar';
import type { ActivityBucket } from '../../shared/activity';
import { createLocalStore, useLocalStore } from './localStore';

export interface ActivityCursor {
  /** The day shown (ISO); its week ends the weeks shown. */
  day: string;
  /** A half hour picked on that day, which narrows the side panel. */
  picked: ActivityBucket | null;
}

// One per window, shared by the Activity page and its side panel.
const cursor = createLocalStore<ActivityCursor>({
  day: isoDate(new Date()),
  picked: null,
});

/** Which day the Activity page shows, and the dot picked on it. */
export function useActivityCursor() {
  return [useLocalStore(cursor), cursor.set] as const;
}

/** A day's standup (`standup.show`, then page `standup`): today by default. */
export function showStandup(day = isoDate(new Date())) {
  cursor.set({ day, picked: null });
}

// The signal selected in the shown day's tree, kept while the page is left.
const signal = createLocalStore<{ id: string | null }>({ id: null });

/** The signal the Activity tree has selected (one per window). */
export function useActivitySignal() {
  const { id } = useLocalStore(signal);
  return [id, (next: string | null) => signal.set({ id: next })] as const;
}
