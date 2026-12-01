// Release readiness as a project page draws it (shared/release-readiness.ts):
// what's still open pinned over the list, each row's pill and why, and the
// head's line. Pure.

import type { Issue } from '../../shared/data/models';
import { formatShortDay, plural } from '../../shared/format';
import { dayStart } from '../../shared/calendar';
import {
  READINESS_SECTIONS,
  readinessSection,
  readinessSummary,
  type ReadinessSection,
  type ReleaseAcross,
  type ReadinessRow,
  type ReleaseNotesGroup,
  type ReleaseReadiness,
} from '../../shared/release-readiness';
import type { GroupTone, IssueGroup } from '../../shared/workflow';
import { toViewItem, type IssueRowTag, type IssueViewGroup } from './issueRow';
import type { ReleaseRowView } from './issueRail';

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
      // By its title too: two projects' Other changes are two groups.
      id: `group:${group.epic?.key ?? ''}:${group.title}`,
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

/**
 * A release across projects as one readiness, for what a project's page
 * draws of one (Still open, its keys): every project's open rows, the
 * totals, the earliest date. Move to next goes by each issue's project.
 */
export function acrossReadiness(across: ReleaseAcross): ReleaseReadiness {
  return {
    project: '',
    release: across.name,
    date: across.first,
    released:
      across.projects.length > 0 && across.projects.every((p) => p.released),
    next: null,
    open: across.projects.flatMap((p) => p.open),
    done: across.done,
    total: across.total,
  };
}

/**
 * The head's line for a release across projects: `4.2 · 2 projects · NW
 * Fri 20 Nov, SHIP Tue 24 Nov, in 4 working days · 18 done · 3 still
 * open`; with one project, a project page's line.
 */
export function acrossHead(
  across: ReleaseAcross,
  daysLeft: number | null,
  now: number,
): string {
  if (across.projects.length === 1)
    return readinessHead(
      { ...across.projects[0], release: across.name },
      daysLeft,
      now,
    );
  const parts = [across.name, plural(across.projects.length, 'project')];
  const dated = across.projects.filter((p) => p.date);
  if (dated.length > 0) {
    const days = dated
      .map(
        (p) =>
          `${p.project} ${formatShortDay(dayStart(p.date!), { near: now })}`,
      )
      .join(', ');
    parts.push(
      daysLeft !== null && daysLeft > 0
        ? `${days}, in ${plural(daysLeft, 'working day')}`
        : days,
    );
  }
  return [...parts, ...readinessSummary(acrossReadiness(across))].join(' · ');
}

/** A project in a release: its row in the release page's panel. */
export interface ReleaseProjectView extends ReleaseRowView {
  project: string;
}

/**
 * Each project in a release, as its page's panel lists them: shipped's mark
 * once all its issues are done, else current's.
 */
export function releaseProjectViews(
  across: ReleaseAcross,
  names: ReadonlyMap<string, string>,
  now: number,
): ReleaseProjectView[] {
  return across.projects.map((readiness) => ({
    project: readiness.project,
    name: names.get(readiness.project) ?? readiness.project,
    meta: [
      readiness.release,
      ...(readiness.date
        ? [formatShortDay(dayStart(readiness.date), { near: now })]
        : []),
      `${readiness.done}/${readiness.total}`,
    ].join(' · '),
    place: {
      role:
        readiness.total > 0 && readiness.done === readiness.total
          ? 'recent'
          : 'current',
      late: false,
    },
  }));
}

const READINESS_TITLES: Record<ReadinessSection, string> = {
  blocked: 'Blocked',
  notStarted: 'Not started',
  review: 'In review or QA',
  progress: 'In progress',
  done: 'Done',
};

const READINESS_TONES: Record<ReadinessSection, GroupTone> = {
  blocked: 'bad',
  notStarted: 'muted',
  review: 'rev',
  progress: 'sel',
  done: 'ok',
};

/**
 * A release page's Readiness grouping (`readinessSection`): Blocked, Not
 * started, In review or QA, In progress, Done, each in the view's order;
 * empty ones too, so a board keeps its columns.
 */
export function readinessSectionGroups(
  issues: readonly Issue[],
): IssueGroup<Issue>[] {
  return READINESS_SECTIONS.map((section) => ({
    id: `readiness:${section}`,
    title: READINESS_TITLES[section],
    marker: { kind: 'dot', tone: READINESS_TONES[section] },
    issues: issues.filter((issue) => readinessSection(issue) === section),
  }));
}
