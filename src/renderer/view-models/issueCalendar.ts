// An issue view's Calendar, shaped for its containers: each issue's row by
// key (the chip draws its type, title and epic from it), and a day on its
// own as one group of rows. Which days an issue covers is
// shared/issue-calendar.ts's.

import { parseIsoDate } from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import { formatDay } from '../../shared/format';
import { issuesByDay } from '../../shared/issue-calendar';
import {
  toViewItem,
  type IssueViewGroup,
  type IssueViewItem,
} from './issueRow';

/** Every row of the view's groups, by its issue's key. */
export function itemsByKey(
  groups: readonly IssueViewGroup[],
): Map<string, IssueViewItem> {
  return new Map(
    groups.flatMap((group) =>
      group.issues.map((item) => [item.issueKey, item] as const),
    ),
  );
}

/** A day on its own (its "+N"): the issues on it, as one group of rows. */
export function calendarDayGroups(
  issues: readonly Issue[],
  date: string,
  now: number,
): IssueViewGroup[] {
  const due = issuesByDay(issues, [date]).get(date) ?? [];
  return [
    {
      id: `day:${date}`,
      title: formatDay(parseIsoDate(date)),
      marker: { kind: 'dot', tone: 'muted' },
      issues: due.map((issue) => toViewItem(issue, now)),
    },
  ];
}
