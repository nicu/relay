// What a timesheet draft says about itself (reference/why-draft/new): a
// short summary for its bar, and for its signals menu the day's activity
// per source and the signals by part of the day.

import {
  DAY_END_HOUR,
  DAY_START_HOUR,
  heatLevel,
  repoTone,
  SLOT_MINUTES,
  slotOf,
  type ActivityKind,
  type SourceTone,
} from '../../shared/activity';
import type { WorklogDraft } from '../../shared/data/models';
import type { DraftEvidence } from '../../shared/timesheet';
import type { HeatCell, IconName } from '../primitives';

/** A kind's icon and how a count of it reads. */
export const KINDS: Record<
  ActivityKind,
  { icon: IconName; one: string; many: string }
> = {
  commit: { icon: 'commit', one: 'commit', many: 'commits' },
  comment: { icon: 'comment', one: 'comment', many: 'comments' },
  status: { icon: 'status-change', one: 'status move', many: 'status moves' },
  created: { icon: 'plus', one: 'issue created', many: 'issues created' },
  assigned: { icon: 'person', one: 'assignment', many: 'assignments' },
  handoff: { icon: 'person', one: 'hand-off', many: 'hand-offs' },
  field: { icon: 'pencil', one: 'field change', many: 'field changes' },
  worklog: { icon: 'clock', one: 'worklog', many: 'worklogs' },
};

/** `1 commit, 4 status moves`: counts by kind, commits first. */
export function draftSummary(draft: WorklogDraft): string {
  return (Object.keys(KINDS) as ActivityKind[])
    .map(
      (kind) =>
        [kind, draft.evidence.filter((s) => s.kind === kind).length] as const,
    )
    .filter(([, n]) => n > 0)
    .map(([kind, n]) => `${n} ${n === 1 ? KINDS[kind].one : KINDS[kind].many}`)
    .join(', ');
}

/** A signal's hue: Jira's, or its repository's (by its place in Settings). */
export function evidenceTone(
  signal: DraftEvidence,
  repos: readonly string[],
): SourceTone {
  return signal.commit
    ? repoTone(Math.max(0, repos.indexOf(signal.commit.repo)))
    : 'jira';
}

export interface DraftLane {
  name: string;
  icon: IconName;
  tone: SourceTone;
  cells: HeatCell[];
}

/**
 * The draft's day by half hour (08–21, wider for signals outside): a row
 * for Jira and each repository it has signals from, labels every two hours,
 * and when the first and last signals were.
 */
export function draftLanes(draft: WorklogDraft, repos: readonly string[]) {
  let from = DAY_START_HOUR;
  let to = DAY_END_HOUR;
  for (const signal of draft.evidence) {
    const hour = new Date(signal.at).getHours();
    from = Math.min(from, hour);
    to = Math.max(to, hour + 1);
  }
  const count = ((to - from) * 60) / SLOT_MINUTES;
  const pad = (h: number) => String(h).padStart(2, '0');
  const sources = new Map<string, DraftEvidence[]>();
  for (const signal of draft.evidence) {
    const name = signal.commit?.repo ?? 'Jira';
    sources.set(name, [...(sources.get(name) ?? []), signal]);
  }
  const names = [...sources.keys()].sort((a, b) =>
    a === 'Jira' ? -1 : b === 'Jira' ? 1 : repos.indexOf(a) - repos.indexOf(b),
  );
  const lanes: DraftLane[] = names.map((name) => {
    const signals = sources.get(name)!;
    const counts = Array.from({ length: count }, () => 0);
    for (const signal of signals) counts[slotOf(signal.at, from)] += 1;
    const max = Math.max(...counts);
    return {
      name,
      icon: name === 'Jira' ? 'diamond-hollow' : 'repo',
      tone: evidenceTone(signals[0], repos),
      cells: counts.map((n) => ({ level: heatLevel(n, max), label: '' })),
    };
  });
  const times = draft.evidence.map((s) => s.at);
  const first = times.length > 0 ? Math.min(...times) : null;
  const last = times.length > 0 ? Math.max(...times) : null;
  return {
    lanes,
    span: first !== null && last !== null ? { first, last } : null,
    axis: Array.from({ length: count }, (_, i) =>
      i % 4 === 0 ? pad(from + i / 2) : null,
    ),
  };
}

/** A draft's signals of one kind, in time order. */
export interface DraftKind {
  kind: ActivityKind;
  signals: DraftEvidence[];
}

/** The signals by kind (commits first), each kind in time order. */
export function draftKinds(draft: WorklogDraft): DraftKind[] {
  return (Object.keys(KINDS) as ActivityKind[])
    .map((kind) => {
      const signals = draft.evidence
        .filter((s) => s.kind === kind)
        .sort((a, b) => a.at - b.at);
      return { kind, signals };
    })
    .filter((group) => group.signals.length > 0);
}

/**
 * A commit's subject without the issue key it opens with (`[PAY-995]: `,
 * `PAY-995 - `): the menu is about that issue already.
 */
export function withoutKey(label: string, issueKey: string): string {
  const key = issueKey.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const stripped = label.replace(
    new RegExp(`^\\s*\\[?${key}\\]?\\s*[:\\-–]?\\s*`, 'i'),
    '',
  );
  return stripped || label;
}

/** `6 status moves → Ready to test`: how many, and where they ended. */
export function statusMovesLabel(signals: readonly DraftEvidence[]): string {
  const last = signals.at(-1)?.label.split(' → ').at(-1);
  return `${signals.length} status moves${last ? ` → ${last}` : ''}`;
}

/** A label as a sentence starts (signals of drafts made before were lower case). */
export const sentence = (label: string) =>
  label.charAt(0).toUpperCase() + label.slice(1);

/** `13 commits on feature/PAY-995`: the branch when they share one. */
export function commitsLabel(signals: readonly DraftEvidence[]): string {
  const branches = new Set(signals.map((s) => s.commit?.branch));
  const [branch] = branches;
  return `${signals.length} commits${branches.size === 1 && branch ? ` on ${branch}` : ''}`;
}
