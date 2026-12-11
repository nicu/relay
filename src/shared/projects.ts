// Jira projects: every one the user can browse (docs/plans/projects.md).

import { DAY_MS, workingDaysBetween, type WorkCalendar } from './calendar';
import type { Issue, IssueRef } from './data/models';
import type { EpicChild, ProjectEpic, ProjectPage } from './data/queries';
import { epicProgress, epicReleases } from './epic';
import { formatAge, plural } from './format';
import { issueKeyProject } from './issue-key';
import { columnOf, EPIC_COLUMNS, epicView, issueTypeKind } from './workflow';

/** A project the user can browse: its key and name. */
export interface ProjectRef {
  key: string;
  name: string;
}

/** A project with its epics, as the sidebar's Projects lists them. */
export interface ProjectEpics {
  key: string;
  /** Jira's name for it, else its key. */
  name: string;
  /** Busiest first, then by name. */
  epics: {
    epic: IssueRef;
    /** How many of your open issues it holds. */
    mine: number;
  }[];
}

/**
 * The epics by project: every open epic of the site's projects and the
 * epics of your open issues, busiest first; every project the user can
 * browse, by key, each listed even without epics, then any other project
 * your issues' epics are in.
 */
export function projectEpics({
  open,
  epics: projectOpenEpics,
  projects,
}: {
  /** Your open issues. */
  open: readonly { epic?: IssueRef }[];
  /** The site's projects' open epics (the `epics` list). */
  epics: readonly IssueRef[] | undefined;
  /** Every project the user can browse; null until first read. */
  projects: readonly ProjectRef[] | null | undefined;
}): ProjectEpics[] {
  const epics = new Map<string, { epic: IssueRef; mine: number }>();
  const add = (epic: IssueRef, mine: number) => {
    const entry = epics.get(epic.key) ?? { epic, mine: 0 };
    entry.mine += mine;
    epics.set(epic.key, entry);
  };
  for (const epic of projectOpenEpics ?? []) add(epic, 0);
  for (const issue of open) if (issue.epic) add(issue.epic, 1);
  const projectOf = (entry: { epic: IssueRef }) =>
    issueKeyProject(entry.epic.key);
  const names = new Map(projects?.map((p) => [p.key, p.name]));
  const keys = [
    ...(projects ?? []).map((p) => p.key).sort(),
    ...[...epics.values()]
      .map(projectOf)
      .filter((key) => !names.has(key))
      .sort(),
  ];
  return [...new Set(keys)].map((key) => ({
    key,
    name: names.get(key) ?? key,
    epics: [...epics.values()]
      .filter((entry) => projectOf(entry) === key)
      .sort(
        (a, b) =>
          b.mine - a.mine ||
          epicView(a.epic).name.localeCompare(epicView(b.epic).name),
      ),
  }));
}

/**
 * A project's issues as its page counts them (`ProjectPage`): each once,
 * from its own list, its done list and its epics' lists (Jira's project
 * list leaves out issues done before the keep window; the done list and an
 * epic's hold them). Epics
 * are counted apart, and subtasks not at all (their parent counts), so the
 * bar adds up the same work as its epics' bars.
 */
export function projectSummary(
  issues: readonly EpicChild[],
  epics: ProjectEpic[],
): ProjectPage {
  const unique = [
    ...new Map(issues.map((issue) => [issue.key, issue])).values(),
  ];
  const counted = unique.filter(
    (issue) => issueTypeKind(issue.type) !== 'epic' && !issue.parent,
  );
  const open = counted.filter((issue) => issue.status.category !== 'done');
  return {
    issues: counted,
    progress: epicProgress(counted),
    releases: epicReleases(counted),
    epics,
    open: open.length,
    unassigned: open.filter((issue) => !issue.assigneeId).length,
  };
}

/**
 * A project's issues in any of these releases, as its page counts them:
 * with those done before the keep window, which its own list leaves out,
 * so a Release filter finds what the rail's Releases count.
 */
export const releaseIssues = (
  page: ProjectPage,
  releases: readonly string[],
): EpicChild[] =>
  releases.length === 0
    ? []
    : page.issues.filter((issue) =>
        issue.fixVersions.some((name) => releases.includes(name)),
      );

/** How many epics a project has, and how many of them are done. */
export function epicCount(epics: readonly ProjectEpic[]) {
  return {
    total: epics.length,
    done: epics.filter(({ epic }) => epic.status.category === 'done').length,
  };
}

/**
 * The figures under a project's title: `50 open · 9 unassigned · 8 epics,
 * 1 done · 2 at risk · oldest in progress PAY-16 3w` (at risk: projected
 * past their target, the Roadmap's; the oldest in progress by creation,
 * its key a link).
 */
export function projectFigures(
  page: ProjectPage,
  { atRisk = 0, now }: { atRisk?: number; now: number },
): string {
  const epics = epicCount(page.epics);
  const oldest = page.issues
    .filter(
      (issue) => columnOf(issue.status, EPIC_COLUMNS)?.id === 'in-progress',
    )
    .sort((a, b) => a.createdAt - b.createdAt)[0];
  return [
    `${page.open} open`,
    `${page.unassigned} unassigned`,
    epics.total > 0 &&
      `${plural(epics.total, 'epic')}${epics.done > 0 ? `, ${epics.done} done` : ''}`,
    atRisk > 0 && `${atRisk} at risk`,
    oldest &&
      `oldest in progress ${oldest.key} ${formatAge(oldest.createdAt, now)}`,
  ]
    .filter(Boolean)
    .join(' · ');
}

/**
 * Work in a project nobody has picked up: open, with no assignee and no
 * epic (nor a parent: a subtask's is its parent's), and not an epic
 * itself. Its page pins them above the rest, in Unclaimed.
 */
export const unclaimed = (issue: Issue) =>
  !issue.assigneeId &&
  !issue.epic &&
  !issue.parent &&
  issue.status.category !== 'done' &&
  issueTypeKind(issue.type) !== 'epic';

/**
 * Working days without an update after which open work has gone quiet: the
 * project page's Gone quiet, as the `quiet` built-in rule counts your own.
 */
export const QUIET_DAYS = 60;

/**
 * Work in a project that has gone quiet: open, not an epic, not Unclaimed,
 * whoever holds it, with no update for more than `QUIET_DAYS` working days
 * (rules' _No update for_, on the same calendar). A status or assignee
 * change on its way to Jira is an update: picked up, it leaves at once. Its
 * page pins them under Unclaimed, in Gone quiet.
 */
export const goneQuiet = (issue: Issue, now: number, calendar: WorkCalendar) =>
  issue.status.category !== 'done' &&
  issueTypeKind(issue.type) !== 'epic' &&
  !unclaimed(issue) &&
  !issue.pendingFields?.status?.pending &&
  !issue.pendingFields?.assignee?.pending &&
  // Fewer calendar days can't hold that many working days: skip the count.
  now - issue.updatedAt > QUIET_DAYS * DAY_MS &&
  workingDaysBetween(issue.updatedAt, now, calendar) > QUIET_DAYS;

/**
 * Projects the user pinned (first in the sidebar, in the order pinned) and
 * hid (out of the sidebar's Projects and Triage, their lists not read),
 * one choice for the whole app, kept per account.
 */
export interface ProjectArrangement {
  pinned: string[];
  hidden: string[];
}

export const NO_ARRANGEMENT: ProjectArrangement = { pinned: [], hidden: [] };

export type ProjectArrangeChange = 'pin' | 'unpin' | 'hide' | 'show';

/** The arrangement after one change: pinning shows it, hiding unpins it. */
export function arrangementAfter(
  { pinned, hidden }: ProjectArrangement,
  key: string,
  change: ProjectArrangeChange,
): ProjectArrangement {
  const without = (keys: string[]) => keys.filter((k) => k !== key);
  switch (change) {
    case 'pin':
      return {
        pinned: pinned.includes(key) ? pinned : [...pinned, key],
        hidden: without(hidden),
      };
    case 'unpin':
      return { pinned: without(pinned), hidden };
    case 'hide':
      return {
        pinned: without(pinned),
        hidden: hidden.includes(key) ? hidden : [...hidden, key],
      };
    case 'show':
      return { pinned, hidden: without(hidden) };
  }
}

/**
 * The arrangement with these projects hidden (each unpinned, as `hide`
 * does) or shown: Choose projects…'s Hide all and Show all, or one box.
 */
export function arrangementWithHidden(
  arrangement: ProjectArrangement,
  keys: readonly string[],
  hidden: boolean,
): ProjectArrangement {
  return keys.reduce(
    (next, key) => arrangementAfter(next, key, hidden ? 'hide' : 'show'),
    arrangement,
  );
}

/** The projects shown, pinned first in the order pinned, then the hidden. */
export function arrangeProjects<T extends { key: string }>(
  projects: readonly T[],
  { pinned, hidden }: ProjectArrangement,
): { shown: T[]; hidden: T[] } {
  const rank = (key: string) => {
    const at = pinned.indexOf(key);
    return at < 0 ? pinned.length : at;
  };
  return {
    shown: projects
      .filter((p) => !hidden.includes(p.key))
      // Stable: the rest keep their order.
      .sort((a, b) => rank(a.key) - rank(b.key)),
    hidden: projects.filter((p) => hidden.includes(p.key)),
  };
}

/** The project keys whose lists are read: every one not hidden. */
export const shownProjectKeys = (
  keys: readonly string[],
  { hidden }: ProjectArrangement,
) => keys.filter((key) => !hidden.includes(key));
