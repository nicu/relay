// Jira projects: the ones the user can browse, and the ones they follow
// (docs/plans/projects.md).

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
  followed: boolean;
  /** Busiest first, then by name. */
  epics: {
    epic: IssueRef;
    /** How many of your open issues it holds. */
    mine: number;
  }[];
}

/**
 * The epics by project: every open epic of the followed projects and the
 * epics of your open issues, busiest first; followed projects first, each
 * listed even without epics (its menu unfollows it), then the others by key.
 */
export function projectEpics({
  open,
  epics: projectOpenEpics,
  projects,
  followed,
}: {
  /** Your open issues. */
  open: readonly { epic?: IssueRef }[];
  /** The followed projects' open epics (the `epics` list). */
  epics: readonly IssueRef[] | undefined;
  projects: readonly ProjectRef[] | null | undefined;
  followed: readonly string[];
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
    ...followed,
    ...[...epics.values()]
      .map(projectOf)
      .filter((key) => !followed.includes(key))
      .sort(),
  ];
  return [...new Set(keys)].map((key) => ({
    key,
    name: names.get(key) ?? key,
    followed: followed.includes(key),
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
  !issue.pending?.status?.pending &&
  !issue.pending?.assignee?.pending &&
  // Fewer calendar days can't hold that many working days: skip the count.
  now - issue.updatedAt > QUIET_DAYS * DAY_MS &&
  workingDaysBetween(issue.updatedAt, now, calendar) > QUIET_DAYS;
