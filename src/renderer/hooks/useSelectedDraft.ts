import type { WorklogDraft } from '../../shared/data/models';
import { createLocalStore, useLocalStore } from './localStore';

// One per window: the Timesheet sets it, its side panel shows the draft.
const selected = createLocalStore<WorklogDraft | null>(null);

/** The one draft selected on the Timesheet, if exactly one is. */
export function useSelectedDraft() {
  return [useLocalStore(selected), selected.set] as const;
}
