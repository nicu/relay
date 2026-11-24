// The sync status and its list of changes not in Jira, shaped
// for SyncStatusPresenter and OutboxPopoverPresenter.

import {
  overallSync,
  type OverallSync,
  type SyncState,
  type TopicSyncStatus,
} from '../../shared/data/sync';
import {
  isRefused,
  type OutboxStatus,
  type SyncMarkers,
} from '../../shared/data/outbox';
import { parseTopic, type Topic } from '../../shared/data/topics';
import {
  formatAge,
  formatAgo,
  formatClock,
  formatDayMonth,
  plural,
  sentenceCase,
  type TimeFormat,
} from '../../shared/format';
import type { IconName, SyncMarkView, DotTone } from '../primitives';

/** Every label the status can show, so it keeps one width. */
export const SYNC_STATUS_LABELS = [
  'Synced',
  'Syncing',
  'Offline',
  'Paused',
  'Not saved',
  'Sync failed',
] as const;

/** The sync status for where the app stands (`overallSync`). */
export function syncStatusView(sync: OverallSync): SyncStatusView {
  switch (sync.state) {
    case 'refused':
      return {
        lead: { icon: 'refused' },
        label: 'Not saved',
        count: sync.refused,
        tone: 'fail',
        detail: `${plural(sync.refused, 'change')} refused by Jira`,
      };
    case 'fetching':
      return { lead: { icon: 'syncing', spin: true }, label: 'Syncing' };
    case 'offline':
      return {
        lead: { icon: 'offline' },
        label: 'Offline',
        count: sync.waiting,
        tone: 'strong',
        detail: offlineDetail(sync),
      };
    case 'paused':
      return {
        lead: { icon: 'clock' },
        label: 'Paused',
        count: sync.waiting,
        tone: 'strong',
        detail: 'Jira is rate limiting Relay. Sync resumes on its own.',
      };
    case 'sending':
      return {
        lead: { icon: 'syncing', spin: true },
        label: 'Syncing',
        count: sync.waiting,
        detail: sync.waiting
          ? `Sending ${plural(sync.waiting, 'change')} to Jira`
          : 'Syncing with Jira',
      };
    case 'failed':
      return {
        lead: { dot: 'bad' },
        label: 'Sync failed',
        count: sync.failures,
        detail: `${plural(sync.failures, 'read')} from Jira failed`,
      };
    case 'synced':
      return {
        lead: { dot: 'ok' },
        label: 'Synced',
        detail: 'Everything is in Jira',
      };
  }
}

/**
 * The sidebar footer's status (docs/plans/shell-redesign.md › 3): the same
 * state in a sentence, its count in the words (`Synced 2 minutes ago`,
 * `Offline · 3 waiting`, `Fetching everything · issues 40 / 120`,
 * `Sync failed · 1`). `fetching`: Fetch Everything's progress, while it runs.
 */
export function sidebarSyncView(
  sync: OverallSync,
  {
    lastSyncedAt,
    now,
    fetching,
    syncing,
    timeFormat = '24h',
  }: {
    lastSyncedAt: number | null;
    now: number;
    fetching?: string;
    /** What's syncing, worded (`syncingText`): the row says it while reading. */
    syncing?: string;
    /** How a pause's end is worded. */
    timeFormat?: TimeFormat;
  },
): SyncStatusView {
  const view = syncStatusView(sync);
  switch (sync.state) {
    case 'refused':
      return { ...view, countNoun: 'refused' };
    case 'fetching':
      return {
        ...view,
        label: fetching
          ? `Fetching everything · ${fetching}`
          : 'Fetching everything',
      };
    case 'offline':
      return {
        ...view,
        label: sync.signedOut ? 'Signed out' : 'Offline',
        countNoun: 'waiting',
      };
    case 'paused':
      return {
        ...view,
        label: `Paused by Jira until ${resumesAt(sync.until, timeFormat)}`,
        countNoun: 'waiting',
      };
    case 'sending':
      return {
        ...view,
        // Reading, nothing to send: what it reads (`Syncing · 40 epics`).
        ...(sync.waiting === 0 && syncing && { label: `Syncing · ${syncing}` }),
        countNoun: 'waiting',
      };
    case 'failed':
      return view;
    case 'synced':
      return {
        ...view,
        label:
          lastSyncedAt === null
            ? 'Synced'
            : `Synced ${formatAgo(lastSyncedAt, now)}`,
      };
  }
}

/** The minute a pause is over by: never one already gone. */
const resumesAt = (until: number, timeFormat: TimeFormat) =>
  formatClock(Math.ceil(until / 60_000) * 60_000, timeFormat);

function offlineDetail({
  waiting,
  signedOut,
}: Extract<OverallSync, { state: 'offline' }>) {
  if (signedOut) return 'Sign in to Jira again to send your changes';
  return waiting
    ? `${plural(waiting, 'change')} waiting to go to Jira`
    : 'Offline';
}

/** The list's heading and sentence for the same state. */
export function outboxHeading(
  state: SyncState,
  outbox: OutboxStatus,
  failures: number,
  pause: { until: number | null; timeFormat?: TimeFormat } = { until: null },
): { icon: IconName; title: string; sentence: string } {
  const sync = overallSync(state, false, outbox, failures, pause.until);
  if (sync.state === 'paused') {
    return {
      icon: 'clock',
      title: 'Paused by Jira',
      sentence: `Jira is rate limiting Relay. It reads and sends again at ${resumesAt(sync.until, pause.timeFormat ?? '24h')}.`,
    };
  }
  if (sync.state === 'refused') {
    return {
      icon: 'refused',
      title: 'Not saved',
      sentence: sync.conflict
        ? 'Changed in Jira since you edited it: keep yours or theirs.'
        : 'Jira refused these. Open one to change it, or discard it.',
    };
  }
  if (sync.state === 'offline' && sync.signedOut) {
    return {
      icon: 'offline',
      title: 'Signed out',
      sentence: 'Sends once you sign in again.',
    };
  }
  if (sync.state === 'offline') {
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
  const parts = parseTopic(topic);
  if (parts.kind === 'issue')
    return {
      label: parts.key,
      text: 'Couldn’t read this issue',
      issueKey: parts.key,
    };
  if (parts.kind === 'epic')
    return {
      label: parts.key,
      text: 'Couldn’t read the epic’s issues',
      issueKey: parts.key,
    };
  if (
    parts.kind === 'list' &&
    (parts.view === 'assigned' || parts.view === 'involved')
  )
    return {
      label: 'My work',
      text: 'Couldn’t read your issues',
      page: 'nav.myWork',
    };
  if (parts.kind === 'worklogs')
    return {
      label: 'Timesheet',
      text: `Couldn’t read the week of ${formatDayMonth(new Date(`${parts.week}T00:00`))}`,
      page: 'nav.timesheet',
    };
  if (parts.kind === 'inbox')
    return {
      label: 'Inbox',
      text: 'Couldn’t read new activity',
      page: 'nav.inbox',
    };
  const name = parts.kind === 'list' ? parts.view : parts.kind;
  return {
    label: sentenceCase(name),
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
    const failed = isRefused(entry);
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
      title: `${sentenceCase(what)} not in Jira yet`,
    };
  }
  return undefined;
}

export interface OutboxRowView {
  id: number;
  issueKey: string;
  /** "To Do → In Progress", "Comment: “Empty state done…”". */
  text: string;
  /** "10:44". */
  time: string;
  failed: boolean;
  /** Changed in Jira since it was made here: the user picks a side. */
  conflict?: boolean;
  /** Why Jira refused it, or that it waits. */
  title: string;
  /** Refused: Jira's reason, shown under it. */
  reason?: string;
  /** The words it carries (a comment's): Copy text keeps them. */
  copyText?: string;
}

/** A topic that failed to sync from Jira. */
export interface SyncFailureRowView {
  topic: Topic;
  /** The issue key, or the page: "ONE-12", "Inbox". */
  label: string;
  /** "Couldn’t read this issue". */
  text: string;
  /** How long since it last synced ("3h"); empty if it never did. */
  time: string;
  /** Jira's reason, shown under it. */
  reason: string;
  title: string;
  /** Where it shows: an issue (or epic) to open, or a page. */
  issueKey?: string;
  page?: 'nav.inbox' | 'nav.myWork' | 'nav.timesheet';
}

/** What the status shows: a dot (Synced) or an icon (Syncing, Offline, Not saved). */
export interface SyncStatusView {
  lead: { dot: DotTone } | { icon: IconName; spin?: boolean };
  label: string;
  /** Changes waiting, or refused. */
  count?: number;
  /** In a sentence, the count's word: `Offline · 3 waiting`. */
  countNoun?: string;
  tone?: 'normal' | 'strong' | 'fail';
  /** The tooltip: what it means now. */
  detail?: string;
}
