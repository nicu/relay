// What an epic's issues add up to, for the epic page: progress by status
// (story points, else issue counts) and the releases they ship in. Pure, so
// main computes it with the page's query and MCP could too.

import type { EpicChild } from './data/queries';
import { isDraftIssueKey } from './new-issue';
import {
  columnOf,
  EPIC_COLUMNS,
  workflowColumns,
  type GroupTone,
} from './workflow';

/** The progress bar's parts, as the legend reads them. */
export type EpicBucket = 'done' | 'review' | 'inProgress' | 'blocked' | 'todo';

/** The bar's order, each with the epic column it sums and its words. */
const BUCKETS: { bucket: EpicBucket; column: string; label: string }[] = [
  { bucket: 'done', column: 'done', label: 'Done' },
  { bucket: 'review', column: 'in-review', label: 'Review' },
  { bucket: 'inProgress', column: 'in-progress', label: 'In progress' },
  { bucket: 'blocked', column: 'blocked', label: 'Blocked' },
  { bucket: 'todo', column: 'todo', label: 'To do' },
];

export interface EpicProgress {
  /** Story points when any issue has them, else issue counts. */
  unit: 'points' | 'issues';
  total: number;
  /** Done's share of the total, 0–1 (0 when there's nothing). */
  done: number;
  /** Every bucket in the bar's order (Done first), empty ones too. */
  buckets: EpicProgressBucket[];
  /** The same, in the board's column order (workflow order). */
  legend: EpicProgressBucket[];
}

export interface EpicProgressBucket {
  bucket: EpicBucket;
  label: string;
  tone: GroupTone;
  amount: number;
}

export interface EpicRelease {
  name: string;
  /** Issues with this version in a done status. */
  done: number;
  total: number;
}

/**
 * The epic's own issues: drafts are left out of every count (they aren't in
 * Jira's epic yet), though they show in their Drafts group.
 */
export const countedEpicIssues = <T extends { key: string }>(
  children: readonly T[],
) => children.filter((child) => !isDraftIssueKey(child.key));

/** What progress reads of an issue: its status, and its points when any has them. */
type Counted = Pick<EpicChild, 'key' | 'status'> &
  Partial<Pick<EpicChild, 'points'>>;

/** Story points when any issue has them, else issue counts. */
export const epicUnit = (children: readonly Counted[]) =>
  children.some((child) => child.points !== undefined) ? 'points' : 'issues';

/** What one issue adds to a total in that unit. */
export const epicAmount = (child: Counted, unit: EpicProgress['unit']) =>
  unit === 'points' ? (child.points ?? 0) : 1;

/** Points per status, or counts when no issue has points; drafts aside. */
export function epicProgress(all: readonly Counted[]): EpicProgress {
  const children = countedEpicIssues(all);
  const unit = epicUnit(children);
  const amounts = new Map<string, number>();
  for (const child of children) {
    const column = columnOf(child.status, EPIC_COLUMNS)?.id ?? 'todo';
    const amount = epicAmount(child, unit);
    amounts.set(column, (amounts.get(column) ?? 0) + amount);
  }
  const total = [...amounts.values()].reduce((sum, n) => sum + n, 0);
  const buckets = BUCKETS.map(({ bucket, column, label }) => ({
    bucket,
    column,
    label,
    tone: EPIC_COLUMNS.find((c) => c.id === column)?.tone ?? 'muted',
    amount: amounts.get(column) ?? 0,
  }));
  return {
    unit,
    total,
    done: total > 0 ? (amounts.get('done') ?? 0) / total : 0,
    buckets,
    legend: workflowColumns(EPIC_COLUMNS).flatMap(
      (column) => buckets.find((b) => b.column === column.id) ?? [],
    ),
  };
}

/**
 * One row per fix version the issues carry, by name (`4.9` before `4.12`);
 * drafts aside.
 */
export function epicReleases(children: readonly EpicChild[]): EpicRelease[] {
  const releases = new Map<string, EpicRelease>();
  for (const child of countedEpicIssues(children)) {
    for (const name of new Set(child.fixVersions)) {
      const release = releases.get(name) ?? { name, done: 0, total: 0 };
      release.total++;
      if (child.status.category === 'done') release.done++;
      releases.set(name, release);
    }
  }
  return [...releases.values()].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

/** A number of points as written: `3`, `0.5`. */
export const formatPoints = (points: number) =>
  String(Number(points.toFixed(2)));
