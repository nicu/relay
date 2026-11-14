// Release readiness as a project page draws it (shared/release-readiness.ts):
// its three groups pinned over the list, each row's pill and why, and the
// head's line. Pure.

import type { Issue } from '../../shared/data/models';
import { formatShortDay, plural } from '../../shared/format';
import { dayStart } from '../../shared/calendar';
import {
  readinessSummary,
  type ReadinessGroup,
  type ReadinessRow,
  type ReleaseNotesGroup,
  type ReleaseReadiness,
} from '../../shared/release-readiness';
import { toViewItem, type IssueRowTag, type IssueViewGroup } from './issueRow';

const tagList = (readiness: ReleaseReadiness) =>
  readiness.tags.map((tag) => tag.name).join(', ');

/** A row's pill: what's off, its evidence the tooltip. */
export function readinessTag(
  group: ReadinessGroup,
  row: ReadinessRow,
): IssueRowTag {
  const title = row.evidence.text;
  switch (group) {
    case 'open':
      return { label: 'open', tone: 'sel', title };
    case 'notInTag':
      return row.branch
        ? { label: 'not merged', tone: 'bad', title }
        : { label: 'not in tag', tone: 'rev', title };
    case 'notInRelease':
      return {
        label:
          row.fixVersions.length > 0
            ? `in ${row.fixVersions.join(', ')}`
            : 'no release',
        tone: 'bad',
        title,
      };
  }
}

/** `4 working days left`, `due today`, `2 working days late`, `no date`. */
export function daysLeftText(daysLeft: number | null) {
  if (daysLeft === null) return 'no release date';
  if (daysLeft <= 0) return 'due today';
  return `${plural(daysLeft, 'working day')} left`;
}

const GROUPS: {
  group: ReadinessGroup;
  title: string;
  tone: 'info' | 'rev' | 'bad';
  detail: (readiness: ReleaseReadiness, daysLeft: number | null) => string;
}[] = [
  {
    group: 'open',
    title: 'Still open',
    tone: 'info',
    detail: (_readiness, daysLeft) => daysLeftText(daysLeft),
  },
  {
    group: 'notInTag',
    title: 'Done in Jira, not in the tag',
    tone: 'rev',
    detail: (readiness) => `no commit naming it is in ${tagList(readiness)}`,
  },
  {
    group: 'notInRelease',
    title: 'In the tag, not in the release',
    tone: 'bad',
    detail: () => 'shipping without being listed',
  },
];

/**
 * The readiness groups pinned over the project's list: Still open, Done in
 * Jira not in the tag, In the tag not in the release; each row as every
 * list draws it, with its pill. Those with no issue stored, and empty
 * groups, are left out. Ids name the release, so each folds per release.
 */
export function readinessGroups(
  readiness: ReleaseReadiness,
  issues: ReadonlyMap<string, Issue>,
  now: number,
  daysLeft: number | null,
): IssueViewGroup[] {
  return GROUPS.flatMap(({ group, title, tone, detail }) => {
    const rows = readiness[group].flatMap((row) => {
      const issue = issues.get(row.key);
      return issue
        ? [{ ...toViewItem(issue, now), tag: readinessTag(group, row) }]
        : [];
    });
    if (rows.length === 0) return [];
    return [
      {
        id: `release-${group}:${readiness.project}/${readiness.release}`,
        title,
        marker: { kind: 'dot', tone },
        issues: rows,
        detail: detail(readiness, daysLeft),
      },
    ];
  });
}

/** Every key readiness lists, and its group. */
export const readinessKeys = (readiness: ReleaseReadiness) =>
  new Set(
    [...readiness.open, ...readiness.notInTag, ...readiness.notInRelease].map(
      (row) => row.key,
    ),
  );

/**
 * The head's line for a release: `4.2 · releases Fri 20 Nov, in 4 working
 * days · tag v4.2.0-rc1 · 3 still open · 1 done, not in the tag`.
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
  parts.push(
    readiness.tags.length > 0
      ? `tag ${readiness.tags.map((tag) => `${tag.name} in ${tag.repo}`).join(', ')}`
      : 'no tag yet',
  );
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
      /** What readiness says of it (`open`, `not in tag`). */
      flag?: IssueRowTag;
    };

const NOTE_FLAGS: Record<ReadinessGroup, IssueRowTag> = {
  open: { label: 'still open', tone: 'sel' },
  notInTag: { label: 'not in tag', tone: 'rev' },
  notInRelease: { label: 'not in release', tone: 'bad' },
};

/** The notes as one list: each epic's heading, then its lines. */
export function releaseNoteRows(
  groups: readonly ReleaseNotesGroup[],
  readiness: ReleaseReadiness,
): ReleaseNoteRowView[] {
  const why = new Map(
    [...readiness.open, ...readiness.notInTag, ...readiness.notInRelease].map(
      (row) => [row.key, row.evidence.text],
    ),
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
      ...(line.flag && {
        flag: { ...NOTE_FLAGS[line.flag], title: why.get(line.key) },
      }),
    })),
  ]);
}
