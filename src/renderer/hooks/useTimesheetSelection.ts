import { createLocalStore, useLocalStore } from './localStore';

// One per window: what's selected on the Timesheet (worklog and draft ids),
// kept while another page shows, as its issue in the side panel is.
const selection = createLocalStore<ReadonlySet<string>>(new Set());

/** The Timesheet's selected worklogs and drafts. */
export function useTimesheetSelection() {
  return [useLocalStore(selection), selection.set] as const;
}
