// Release readiness as a project page draws it (shared/release-readiness.ts):
// what's still open pinned over the list, each row's pill and why, and the
// head's line. Pure.

import type { Issue } from '../../shared/data/models';
import { formatShortDay, plural } from '../../shared/format';
import { dayStart } from '../../shared/calendar';
import {
  readinessSummary,
  type ReadinessRow,
  type ReleaseNotesGroup,
  type ReleaseReadiness,
} from '../../shared/release-readiness';
import { toViewItem, type IssueRowTag, type IssueViewGroup } from './issueRow';

/** A row's pill: still open, its status the tooltip. */
export const readinessTag = (row: ReadinessRow): IssueRowTag => ({
  label: 'open',
  tone: 'sel',
  title: row.evidence.text,
});

/** `4 working days left`, `due today`, `2 working days late`, `no date`. */
export function daysLeftText(daysLeft: number | null) {
  if (daysLeft === null) return 'no release date';
  if (daysLeft <= 0) return 'due today';
  return `${plural(daysLeft, 'working day')} left`;
}

/**
 * Still open, pinned over the project's list, each row as every list draws
 * it, with its pill. Those with no issue stored are left out, and the group
 * when none is left. Its id names the release, so it folds per release.
 */
export function readinessGroups(
  readiness: ReleaseReadiness,
  issues: ReadonlyMap<string, Issue>,
  now: number,
  daysLeft: number | null,
): IssueViewGroup[] {
  const rows = readiness.open.flatMap((row) => {
    const issue = issues.get(row.key);
    return issue ? [{ ...toViewItem(issue, now), tag: readinessTag(row) }] : [];
  });
  if (rows.length === 0) return [];
  return [
    {
      id: `release-open:${readiness.project}/${readiness.release}`,
      title: 'Still open',
      marker: { kind: 'dot', tone: 'info' },
      issues: rows,
      detail: daysLeftText(daysLeft),
    },
  ];
}

/** Every key readiness lists. */
export const readinessKeys = (readiness: ReleaseReadiness) =>
  new Set(readiness.open.map((row) => row.key));

/**
 * The head's line for a release: `4.2 · releases Fri 20 Nov, in 4 working
 * days · 18 done · 3 still open`.
 */
export function readinessHead(
  readiness: ReleaseReadiness,
  daysLeft: number | null,
  now: number,
): string {
  const parts = [readiness.release];
  if (readiness.date) {
    const day = formatShortDay(dayStart(readiness.date), { near: now });
    parts.push(
      readiness.released
        ? `released ${day}`
        : daysLeft !== null && daysLeft > 0
          ? `releases ${day}, in ${plural(daysLeft, 'working day')}`
          : `releases ${day}`,
    );
  }
  return [...parts, ...readinessSummary(readiness)].join(' · ');
}

/** One row of the notes list: an epic's heading or an issue's line. */
export type ReleaseNoteRowView =
  | { kind: 'group'; id: string; title: string; count: number }
  | {
      kind: 'line';
      id: string;
      key: string;
      text: string;
      edited: boolean;
      /** Still open in the release. */
      flag?: IssueRowTag;
    };

const OPEN_FLAG: IssueRowTag = { label: 'still open', tone: 'sel' };

/** The notes as one list: each epic's heading, then its lines. */
export function releaseNoteRows(
  groups: readonly ReleaseNotesGroup[],
  readiness: ReleaseReadiness,
): ReleaseNoteRowView[] {
  const why = new Map(
    readiness.open.map((row) => [row.key, row.evidence.text]),
  );
  return groups.flatMap((group): ReleaseNoteRowView[] => [
    {
      kind: 'group',
      id: `group:${group.epic?.key ?? ''}`,
      title: group.title,
      count: group.lines.length,
    },
    ...group.lines.map((line): ReleaseNoteRowView => ({
      kind: 'line',
      id: line.key,
      key: line.key,
      text: line.text,
      edited: line.edited,
      ...(line.open && {
        flag: { ...OPEN_FLAG, title: why.get(line.key) },
      }),
    })),
  ]);
}
