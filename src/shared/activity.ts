// What the user did, from every source, as one list of signals: the Activity
// page draws them, and timesheets will be filled from them
// (docs/plans/activity.md).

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

/** The half hour slots a day's row spans: 08:00–21:00, wider for signals outside. */
export function slotWindow(signals: readonly ActivitySignal[]) {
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
