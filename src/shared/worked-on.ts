// What the user worked on lately, for the filter bar's Worked on field
// (docs/epic-page.md › Filters): the issues they logged work on, moved,
// commented on, edited or were assigned in a window. Main reads the
// signals (query `workedOn`); this decides which count and where.

import type { ActivityKind } from './activity';
import { addDays, monthRange, startOfWeekOn } from './calendar';

/** The windows the field offers: this week, this month, last month. */
export type WorkedOnWindow = 'week' | 'month' | 'lastMonth';

export const WORKED_ON_WINDOWS: readonly WorkedOnWindow[] = [
  'week',
  'month',
  'lastMonth',
];

/** The keys of the issues worked on in each window. */
export type WorkedOn = Record<WorkedOnWindow, string[]>;

/**
 * Signals that are work on an issue: a worklog, a status change, a
 * comment, an edit (creating it, handing it off, any field), or being
 * assigned it. Commits aren't: the field is about Jira.
 */
const WORK: ReadonlySet<ActivityKind> = new Set<ActivityKind>([
  'worklog',
  'status',
  'comment',
  'created',
  'field',
  'handoff',
  'assigned',
]);

/** Each window's days (YYYY-MM-DD, `to` not included) around `today`. */
export function workedOnRanges(
  today: string,
  weekStartsOn: number,
): Record<WorkedOnWindow, { from: string; to: string }> {
  const week = startOfWeekOn(today, weekStartsOn);
  return {
    week: { from: week, to: addDays(week, 7) },
    month: monthRange(undefined, today),
    lastMonth: monthRange('last', today),
  };
}

/**
 * The issues worked on in each window, from signals (epoch ms) and each
 * window's start and end (epoch ms, end not included).
 */
export function workedOnKeys(
  signals: readonly { at: number; kind: ActivityKind; issueKey?: string }[],
  windows: Record<WorkedOnWindow, { start: number; end: number }>,
): WorkedOn {
  const found = Object.fromEntries(
    WORKED_ON_WINDOWS.map((window) => [window, new Set<string>()]),
  ) as Record<WorkedOnWindow, Set<string>>;
  for (const signal of signals) {
    if (!signal.issueKey || !WORK.has(signal.kind)) continue;
    for (const window of WORKED_ON_WINDOWS) {
      const { start, end } = windows[window];
      if (signal.at >= start && signal.at < end)
        found[window].add(signal.issueKey);
    }
  }
  return Object.fromEntries(
    WORKED_ON_WINDOWS.map((window) => [window, [...found[window]].sort()]),
  ) as WorkedOn;
}

/** No issue worked on: before the read arrives. */
export const NOT_WORKED_ON: WorkedOn = { week: [], month: [], lastMonth: [] };
