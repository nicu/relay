import type { DotTone } from '../primitives';

export interface SyncStatus {
  tone: DotTone;
  label: string;
}

/** Placeholder until the Jira sync engine exists. */
export function useSyncStatus(): SyncStatus {
  return { tone: 'ok', label: 'Synced' };
}
