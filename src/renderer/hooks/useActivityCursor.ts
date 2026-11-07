import { isoDate } from '../../shared/calendar';
import type { ActivityBucket, ActivityView } from '../../shared/activity';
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

// Kept while the window lives: the view last chosen shows again.
const view = createLocalStore<ActivityView>('activity');

/** What the Activity page shows (its header's switch, `activity.setView`). */
export function useActivityView() {
  return [useLocalStore(view), view.set] as const;
}

/** Shows the Activity page's view (`activity.setView`). */
export const setActivityView = (next: ActivityView) => view.set(next);

/** A day's standup on the Activity page (`standup.show`): today by default. */
export function showStandup(day = isoDate(new Date())) {
  cursor.set({ day, picked: null });
  view.set('standup');
}
