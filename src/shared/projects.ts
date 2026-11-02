// Jira projects: the ones the user can browse, and the ones they follow
// (docs/plans/projects.md).

import type { IssueRef } from './data/models';
import { issueKeyProject } from './issue-key';
import { epicView } from './workflow';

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
