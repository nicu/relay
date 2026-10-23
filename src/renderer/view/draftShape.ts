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

const PARTS = [
  { name: 'Morning', until: 12 },
  { name: 'Afternoon', until: 17 },
  { name: 'Evening', until: 24 },
];

/** The signals by part of the day, in time order. */
export function draftGroups(draft: WorklogDraft) {
  const sorted = [...draft.evidence].sort((a, b) => a.at - b.at);
  return PARTS.map((part, index) => ({
    name: part.name,
    signals: sorted.filter((s) => {
      const hour = new Date(s.at).getHours();
      return (
        hour < part.until && (index === 0 || hour >= PARTS[index - 1].until)
      );
    }),
  })).filter((group) => group.signals.length > 0);
}
