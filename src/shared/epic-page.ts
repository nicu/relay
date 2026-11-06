// An epic's page: which issues it lists, and what its timeline says about
// the pace.

import { dayStart } from './calendar';
import type { Issue } from './data/models';
import {
  PACE_MIN_FINISHED,
  PACE_WEEKS,
  type TimelinePace,
} from './epic-timeline';
import { formatDayMonth, formatDayTitle, plural } from './format';
import { countedEpicIssues, formatPoints, type EpicProgress } from './epic';
import type { IssueGrouping } from './issue-display';
import { filterIssues, type IssueFilters } from './issue-filters';
import type { WorkedOn } from './worked-on';
import { isDraftIssueKey } from './new-issue';
import { groupIssues, type IssueColumn, type IssueGroup } from './workflow';

/** How far along an epic is (`EpicProgress.done`, 0–1), as its bar says it: `50%`. */
export const donePercent = (done: number) => `${Math.round(done * 100)}%`;

/** A day on an epic's page: `Today`, `Mon, 5 Oct`, with its year if another. */
export function epicDay(day: string, now: number) {
  return formatDayTitle(dayStart(day), now, { otherYear: true });
}

/**
 * Those the filter bar lets through. Drafts always show, whoever they're for
 * and whatever they are: their own column is how they're found before
 * they're published.
 */
export function shownEpicIssues<T extends Issue>(
  all: readonly T[],
  filters: IssueFilters,
  now: number,
  workedOn?: WorkedOn,
  /** The keys the view's JQL lets through (`filterIssues`). */
  jqlKeys?: ReadonlySet<string> | null,
): T[] {
  const chosen = filterIssues(all, filters, now, workedOn, jqlKeys);
  const shown = new Set(chosen.map((child) => child.key));
  return [
    ...chosen,
    ...all.filter(
      (child) => isDraftIssueKey(child.key) && !shown.has(child.key),
    ),
  ];
}

/** Whose pace the timeline reads, with the people filter on it. */
export type PaceOf = 'this' | 'your' | 'their';

/** The people filter narrows the pace too: say whose it is. */
export function paceOf(chosen: readonly string[], me: string | null): PaceOf {
  if (chosen.length === 0) return 'this';
  return chosen.length === 1 && chosen[0] === me ? 'your' : 'their';
}

/** A day of the pace's range, with its year when it isn't this year's. */
function rangeDay(day: string, now: number) {
  const at = dayStart(day);
  return formatDayMonth(at, {
    year: new Date(at).getFullYear() !== new Date(now).getFullYear(),
  });
}

/**
 * `At this pace: 24 Nov (18 Nov – 2 Dec)`, `… (3 Mar 2027 at the
 * earliest)`, `At your pace: …`, or why there's no date.
 */
export function paceText(
  pace: TimelinePace | null | undefined,
  whose: PaceOf,
  now: number,
) {
  const lead = `At ${whose} pace`;
  switch (pace?.kind) {
    case 'at': {
      // The fastest and slowest weeks' finish, when they differ: the band.
      // A week with nothing done gives no latest, only the earliest.
      let range = '';
      if (pace.late === undefined) {
        range = ` (${rangeDay(pace.early, now)} at the earliest)`;
      } else if (pace.early !== pace.late) {
        range = ` (${rangeDay(pace.early, now)} – ${rangeDay(pace.late, now)})`;
      }
      return `${lead}: ${epicDay(pace.day, now)}${range}`;
    }
    case 'thin':
      return `${lead}: too little done lately to give a date`;
    case 'stalled':
      return `${lead}: nothing done in the last ${PACE_WEEKS} weeks`;
    case 'done':
      return 'All done';
    default:
      return undefined;
  }
}

/** What a date, or too little to give one, rests on. `unit` words what's left. */
export function paceDetail(
  pace: TimelinePace | null | undefined,
  whose: PaceOf,
  unit: (amount: number) => string,
) {
  if (pace?.kind !== 'at' && pace?.kind !== 'thin') return undefined;
  const by = whose === 'this' ? '' : ' by the people chosen';
  const wants =
    pace.kind === 'thin' ? ` A date needs at least ${PACE_MIN_FINISHED}.` : '';
  return `Based on ${plural(pace.finished, 'issue')} done in the last ${PACE_WEEKS} weeks${by}; ${unit(pace.left)} left.${wants}`;
}

// ── Its size and its groups ────────────────────────────────────────────────

/**
 * `10 issues · 27 pts`; points only when some issue has them. Drafts aren't
 * counted; none of the epic's own, nothing.
 */
export function epicSize(
  children: readonly { key: string }[],
  progress: EpicProgress | undefined,
) {
  const count = countedEpicIssues(children).length;
  if (count === 0) return undefined;
  return [
    plural(count, 'issue'),
    progress?.unit === 'points' && `${formatPoints(progress.total)} pts`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Drafts apart from the rest, each in the order given. */
export function splitDrafts<T extends { key: string }>(children: readonly T[]) {
  return {
    drafts: children.filter((child) => isDraftIssueKey(child.key)),
    rest: children.filter((child) => !isDraftIssueKey(child.key)),
  };
}

/**
 * Drafts apart (they lead, in their own group, as on My work); the rest
 * grouped as the view says, by status in workflow order: the epic's columns
 * (Blocked split out), or one per Jira status.
 */
export function epicIssueGroups<T extends Issue>(
  children: readonly T[],
  grouping: IssueGrouping,
  columns: readonly IssueColumn[] | undefined,
): { drafts: T[]; groups: IssueGroup<T>[] } {
  const { drafts, rest } = splitDrafts(children);
  return { drafts, groups: groupIssues(rest, grouping, columns) };
}
