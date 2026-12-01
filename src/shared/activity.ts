// What the user did, from every source, as one list of signals: the Activity
// page draws them, and timesheets will be filled from them
// (docs/plans/activity.md).

import { dayOf } from './calendar';
import type { TreeNode } from './tree';

/** What the Activity page shows: its activity as heatmaps, or the day's standup. */
export type ActivityView = 'activity' | 'standup';

/** Where a signal came from. */
export type ActivitySource = 'jira' | 'git';

export type ActivityKind =
  | 'commit'
  | 'comment'
  | 'status'
  | 'created'
  | 'assigned'
  /** The user assigned the issue to someone else (or nobody): handing it off. */
  | 'handoff'
  | 'field'
  | 'worklog';

export interface ActivitySignal {
  /** The event's id, `w:<worklog id>`, or `g:<repo id>:<sha>`. */
  id: string;
  source: ActivitySource;
  /** `jira`, or the repository's id. */
  lane: string;
  /** Epoch ms. */
  at: number;
  kind: ActivityKind;
  issueKey?: string;
  /** One line: `status → In Review`, a commit's subject. */
  label: string;
  /** A worklog's time. */
  seconds?: number;
  /** A field change's field (`Rank`, `description`), for ignoring some. */
  field?: string;
  /** A commit's whereabouts: its repository's name, its sha, the branch it was found on. */
  commit?: CommitSource;
}

/** Where a commit came from, for showing its source. */
export interface CommitSource {
  repo: string;
  sha: string;
  branch?: string;
}

export interface ActivityLane {
  id: string;
  source: ActivitySource;
  name: string;
}

export interface Activity {
  /** Jira first, then each linked repository. */
  lanes: ActivityLane[];
  /** In the range asked for, oldest first. */
  signals: ActivitySignal[];
  /** The summaries of the issues the signals name, as far as stored. */
  summaries: Record<string, string>;
}

/** How a git scan and the Jira read for Activity stand (store `activity.scan`). */
export interface ActivityScan {
  scanning: boolean;
  /** When the last git scan finished (epoch ms). */
  scannedAt: number | null;
  /** Repositories the last scan couldn't read, with git's words. */
  errors: { repo: string; message: string }[];
}

/** How far back a scan reads git, and the first Jira read goes (days). */
export const GIT_SCAN_DAYS = 92;
export const OWN_ACTIVITY_DAYS = 62;

/** First and last half hour slot a day's row shows (08:00 to 21:00). */
export const SLOT_MINUTES = 30;
export const DAY_START_HOUR = 8;
export const DAY_END_HOUR = 21;

/** Counts per bucket as levels 0–4, relative to the busiest bucket. */
export function heatLevel(count: number, max: number): number {
  if (count <= 0 || max <= 0) return 0;
  return Math.min(4, Math.max(1, Math.ceil((count / max) * 4)));
}

/** A lane's hue: Jira's, a repository's (by its place), or a sum's grey. */
export type SourceTone =
  | 'jira'
  | 'sum'
  | 's1'
  | 's2'
  | 's3'
  | 's4'
  | 's5'
  | 's6';

const REPO_TONES: SourceTone[] = ['s1', 's2', 's3', 's4', 's5', 's6'];

/** The hue of the `index`th repository. */
export function repoTone(index: number): SourceTone {
  return REPO_TONES[index % REPO_TONES.length];
}

/** The slots a day's row spans. */
export interface SlotWindow {
  fromHour: number;
  count: number;
}

/** The half hour slots a day's row spans: 08:00–21:00, wider for signals outside. */
export function slotWindow(
  signals: readonly Pick<ActivitySignal, 'at'>[],
): SlotWindow {
  let from = DAY_START_HOUR;
  let to = DAY_END_HOUR;
  for (const signal of signals) {
    const hour = new Date(signal.at).getHours();
    from = Math.min(from, hour);
    to = Math.max(to, hour + 1);
  }
  const perHour = 60 / SLOT_MINUTES;
  return { fromHour: from, count: (to - from) * perHour };
}

/** Which slot of the window a time falls in. */
export function slotOf(at: number, fromHour: number): number {
  const date = new Date(at);
  return Math.floor(
    ((date.getHours() - fromHour) * 60 + date.getMinutes()) / SLOT_MINUTES,
  );
}

/** `14:30` for a slot, in 24 hours. */
export function slotStart(slot: number, fromHour: number): string {
  const minutes = fromHour * 60 + slot * SLOT_MINUTES;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** How a count of each kind reads, `[one, many]`, in the order drafts list them (commits first). */
export const ACTIVITY_NOUNS: Record<ActivityKind, [string, string]> = {
  commit: ['commit', 'commits'],
  comment: ['comment', 'comments'],
  status: ['status move', 'status moves'],
  created: ['issue created', 'issues created'],
  assigned: ['assignment', 'assignments'],
  handoff: ['hand-off', 'hand-offs'],
  field: ['field change', 'field changes'],
  worklog: ['worklog', 'worklogs'],
};

/** Every kind, commits first. */
export const ACTIVITY_KINDS = Object.keys(ACTIVITY_NOUNS) as ActivityKind[];

/** A signal's hue: Jira's (no repository), or its repository's by its place in `repos`. */
export function signalTone(
  repo: string | undefined,
  repos: readonly string[],
): SourceTone {
  return repo === undefined
    ? 'jira'
    : repoTone(Math.max(0, repos.indexOf(repo)));
}

/** A picked dot: a lane (`git`: every repository) on a day, at a slot or all day. */
export interface ActivityBucket {
  lane: string;
  day: string;
  slot: number | null;
}

/**
 * Whether a signal is in a lane: `jira`, `git` (every repository, when
 * there are several) or a repository's id; any other lane (`all`) holds
 * every signal.
 */
export function inLane(
  activity: Activity,
  lane: string,
): (signal: ActivitySignal) => boolean {
  const repos = activity.lanes.filter((l) => l.source === 'git');
  if (lane === 'jira') return (s) => s.source === 'jira';
  if (lane === 'git' && repos.length > 1) return (s) => s.source === 'git';
  if (repos.some((repo) => repo.id === lane)) return (s) => s.lane === lane;
  return () => true;
}

/** What a picked dot holds. */
export function bucketSignals(
  activity: Activity,
  bucket: ActivityBucket,
  window: SlotWindow,
): ActivitySignal[] {
  const has = inLane(activity, bucket.lane);
  return activity.signals.filter(
    (s) =>
      has(s) &&
      dayOf(s.at) === bucket.day &&
      (bucket.slot === null || slotOf(s.at, window.fromHour) === bucket.slot),
  );
}

/** The key of the group of commits that name no issue. */
const NO_ISSUE = '';

/** A row of a picked dot's tree: an issue, or one of its signals. */
export type BucketNode =
  | { kind: 'issue'; key: string; summary: string; count: number }
  | { kind: 'signal'; signal: ActivitySignal; issueKey: string | null };

/** Signals by issue, the busiest first; commits naming none last. */
export function rootsOf(
  activity: Activity,
  signals: ActivitySignal[],
): TreeNode<BucketNode>[] {
  const byKey = new Map<string, ActivitySignal[]>();
  for (const signal of signals) {
    const key = signal.issueKey ?? NO_ISSUE;
    byKey.set(key, [...(byKey.get(key) ?? []), signal]);
  }
  return [...byKey]
    .sort(
      ([a, x], [b, y]) =>
        Number(a === NO_ISSUE) - Number(b === NO_ISSUE) || y.length - x.length,
    )
    .map(([key, list]) => ({
      key: `issue:${key}`,
      item: {
        kind: 'issue',
        key,
        summary: key ? (activity.summaries[key] ?? '') : 'No issue',
        count: list.length,
      },
      children: list.map((signal) => ({
        key: signal.id,
        item: { kind: 'signal', signal, issueKey: key || null },
      })),
    }));
}

/** The latest day on or before `onOrBefore` with a signal on `issueKey`, or null. */
export function latestSignalDay(
  activity: Activity,
  issueKey: string,
  onOrBefore: string,
): string | null {
  let latest: string | null = null;
  for (const signal of activity.signals) {
    if (signal.issueKey !== issueKey) continue;
    const day = dayOf(signal.at);
    if (day <= onOrBefore && (latest === null || day > latest)) latest = day;
  }
  return latest;
}
