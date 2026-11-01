// The title bar's sync status and its list of changes not in Jira, shaped
// for SyncStatusPresenter and OutboxPopoverPresenter.

import type { SyncState, TopicSyncStatus } from '../../shared/data/sync';
import type { OutboxStatus, SyncMarkers } from '../../shared/data/outbox';
import type { Topic } from '../../shared/data/topics';
import {
  formatAge,
  formatClock,
  formatDayMonth,
  plural,
  type TimeFormat,
} from '../../shared/format';
import type {
  OutboxRowView,
  SyncFailureRowView,
} from '../presenters/OutboxPopoverPresenter';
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
  failures: number,
): SyncStatusView {
  const waiting = outbox.entries.length;
  const failed = outbox.entries.filter(
    (e) => e.state === 'failed' || e.state === 'conflict',
  ).length;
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
      count: failures,
      detail: `${plural(failures, 'read')} from Jira failed`,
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
  failures: number,
): { icon: IconName; title: string; sentence: string } {
  const failed = outbox.entries.filter(
    (e) => e.state === 'failed' || e.state === 'conflict',
  ).length;
  if (failed) {
    return {
      icon: 'refused',
      title: 'Not saved',
      sentence: outbox.entries.some((e) => e.state === 'conflict')
        ? 'Changed in Jira since you edited it: keep yours or theirs.'
        : 'Jira refused these. Open one to change it, or discard it.',
    };
  }
  if (outbox.paused) {
    return {
      icon: 'offline',
      title: 'Signed out',
      sentence: 'Sends once you sign in again.',
    };
  }
  if (state === 'offline') {
    return {
      icon: 'offline',
      title: 'Offline',
      sentence: 'Sends when you’re back online.',
    };
  }
  if (!outbox.entries.length && failures) {
    return {
      icon: 'refused',
      title: 'Sync failed',
      sentence:
        'Jira didn’t answer these. Try again, or dismiss what no longer exists.',
    };
  }
  return {
    icon: 'syncing',
    title: 'Sending',
    sentence: 'Sending to Jira now.',
  };
}

/** What a topic is, in the list's key and text columns, and where it shows. */
function topicLabel(
  topic: Topic,
): Pick<SyncFailureRowView, 'label' | 'text' | 'issueKey' | 'page'> {
  if (topic.startsWith('issue:')) {
    const key = topic.slice('issue:'.length);
    return { label: key, text: 'Couldn’t read this issue', issueKey: key };
  }
  if (topic.startsWith('list:epic:')) {
    const key = topic.slice('list:epic:'.length);
    return {
      label: key,
      text: 'Couldn’t read the epic’s issues',
      issueKey: key,
    };
  }
  if (topic === 'list:assigned' || topic === 'list:involved')
    return {
      label: 'My work',
      text: 'Couldn’t read your issues',
      page: 'nav.myWork',
    };
  if (topic.startsWith('worklogs:')) {
    const week = new Date(`${topic.slice('worklogs:'.length)}T00:00`);
    return {
      label: 'Timesheet',
      text: `Couldn’t read the week of ${formatDayMonth(week)}`,
      page: 'nav.timesheet',
    };
  }
  if (topic === 'inbox')
    return {
      label: 'Inbox',
      text: 'Couldn’t read new activity',
      page: 'nav.inbox',
    };
  const name = topic.replace(/^list:/, '');
  return {
    label: `${name[0].toUpperCase()}${name.slice(1)}`,
    text: 'Couldn’t read it from Jira',
  };
}

/** What failed to sync, for the same list, under the changes. */
export function syncFailureRows(
  failures: TopicSyncStatus[],
  now: number,
  timeFormat: TimeFormat,
): SyncFailureRowView[] {
  return failures.map((failure) => {
    const reason = failure.error ?? 'Jira gave no reason.';
    const synced = failure.lastSyncedAt;
    return {
      topic: failure.topic,
      ...topicLabel(failure.topic),
      time: synced ? formatAge(synced, now) : '',
      reason,
      title: synced
        ? `Last read ${formatClock(synced, timeFormat, { weekday: true })}. ${reason}`
        : `Never read from Jira. ${reason}`,
    };
  });
}

/** A change's tooltip: why it isn't in Jira. */
function outboxRowTitle(
  { state, error }: OutboxStatus['entries'][number],
  failed: boolean,
) {
  if (state === 'conflict') {
    return `${error ?? 'Changed in Jira since.'} Keep yours, or Jira’s?`;
  }
  if (failed) return `Jira refused it: ${error ?? 'no reason given'}`;
  return error ? `Not in Jira yet. Last try: ${error}` : 'Not in Jira yet';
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
      conflict: entry.state === 'conflict',
      // Refused: Jira's reason under it (a conflict's says what to choose).
      reason: failed ? (entry.error ?? 'Jira gave no reason.') : undefined,
      copyText: entry.copyText,
      title: outboxRowTitle(entry, failed),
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
