// The title bar's sync status and its list of changes not in Jira, shaped
// for SyncStatusPresenter and OutboxPopoverPresenter.

import type { SyncState } from '../../shared/data/sync';
import type { OutboxStatus, SyncMarkers } from '../../shared/data/outbox';
import { formatClock, plural, type TimeFormat } from '../../shared/format';
import type { OutboxRowView } from '../presenters/OutboxPopoverPresenter';
import type { SyncStatusView } from '../presenters/SyncStatusPresenter';
import type { IconName, SyncMarkView } from '../primitives';

/** Every label the status can show, so it keeps one width. */
export const SYNC_STATUS_LABELS = [
  'Synced',
  'Syncing',
  'Offline',
  'Not saved',
  'Sync failed',
] as const;

/**
 * Refused changes win, then a long fetch, then offline (with what waits),
 * then sending; else the read sync's own state.
 */
export function syncStatusView(
  state: SyncState,
  fetching: boolean,
  outbox: OutboxStatus,
): SyncStatusView {
  const waiting = outbox.entries.length;
  const failed = outbox.entries.filter((e) => e.state === 'failed').length;
  if (failed) {
    return {
      lead: { icon: 'refused' },
      label: 'Not saved',
      count: failed,
      tone: 'fail',
      detail: `${plural(failed, 'change')} refused by Jira`,
    };
  }
  if (fetching) {
    return { lead: { icon: 'syncing', spin: true }, label: 'Syncing' };
  }
  if (state === 'offline' || outbox.paused) {
    return {
      lead: { icon: 'offline' },
      label: 'Offline',
      count: waiting,
      tone: 'strong',
      detail: outbox.paused
        ? 'Sign in to Jira again to send your changes'
        : waiting
          ? `${plural(waiting, 'change')} waiting to go to Jira`
          : 'Offline',
    };
  }
  if (waiting || state === 'syncing') {
    return {
      lead: { icon: 'syncing', spin: true },
      label: 'Syncing',
      count: waiting,
      detail: waiting
        ? `Sending ${plural(waiting, 'change')} to Jira`
        : 'Syncing with Jira',
    };
  }
  if (state === 'error') {
    return {
      lead: { dot: 'bad' },
      label: 'Sync failed',
      detail: 'Sync failed',
    };
  }
  return {
    lead: { dot: 'ok' },
    label: 'Synced',
    detail: 'Everything is in Jira',
  };
}

/** The list's heading and sentence for the same state. */
export function outboxHeading(
  state: SyncState,
  outbox: OutboxStatus,
): { icon: IconName; title: string; sentence: string } {
  const waiting = outbox.entries.length;
  const failed = outbox.entries.filter((e) => e.state === 'failed').length;
  const changes = plural(waiting, 'change');
  if (failed) {
    return {
      icon: 'refused',
      title: 'Not saved',
      sentence: `Jira refused ${plural(failed, 'change')}. Hover one to see why, then retry or discard it.`,
    };
  }
  if (outbox.paused) {
    return {
      icon: 'offline',
      title: 'Signed out',
      sentence: `${changes} ${waiting === 1 ? 'is' : 'are'} saved on this computer and go to Jira once you sign in again.`,
    };
  }
  if (state === 'offline') {
    return {
      icon: 'offline',
      title: 'Offline',
      sentence: `${changes} ${waiting === 1 ? 'is' : 'are'} saved on this computer and go to Jira on their own when you are back online.`,
    };
  }
  return {
    icon: 'syncing',
    title: 'Sending',
    sentence: `${changes} ${waiting === 1 ? 'is' : 'are'} on the way to Jira.`,
  };
}

export function outboxRows(
  outbox: OutboxStatus,
  timeFormat: TimeFormat,
): OutboxRowView[] {
  return outbox.entries.map((entry) => {
    const failed = entry.state === 'failed' || entry.state === 'conflict';
    return {
      id: entry.id,
      issueKey: entry.issueKey,
      text: entry.label,
      time: formatClock(entry.createdAt, timeFormat),
      failed,
      title: failed
        ? `Jira refused it: ${entry.error ?? 'no reason given'}`
        : entry.error
          ? `Not in Jira yet. Last try: ${entry.error}`
          : 'Not in Jira yet',
    };
  });
}

/** A change's mark on what changed: `status`, `assignee`. */
export function syncMarkView(
  what: string,
  marker?: SyncMarkers,
): SyncMarkView | undefined {
  if (marker?.syncError) {
    return {
      state: 'failed',
      title: `Jira refused the ${what}: ${marker.syncError}`,
    };
  }
  if (marker?.pending) {
    return {
      state: 'pending',
      title: `${what[0].toUpperCase()}${what.slice(1)} not in Jira yet`,
    };
  }
  return undefined;
}
