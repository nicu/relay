// The site's statuses as rules name them: one per name across projects, the
// ref a pick saves, and a saved ref checked against what the site has now.
// The rule editor, the Assistant and MCP rule tools all decide it here.

import type { StatusCategory } from '../data/models';
import type { ProjectStatuses } from '../data/rules';
import { CATEGORY_ORDER } from '../workflow';
import type { StatusRef } from './model';

/** A status as rules offer it: one per name, across projects. */
export interface StatusChoice {
  name: string;
  /** The first project's; one name keeps one category. */
  category: StatusCategory;
  /** Every status id with this name (several in team-managed projects). */
  ids: string[];
  /** The projects that have it. */
  projects: string[];
}

/** A status name as a choice is keyed: ignoring case. */
export const nameKey = (name: string) => name.toLowerCase();

/**
 * Every project's statuses, one per name, To do → In progress → Done.
 * `project` keeps to that project's statuses.
 */
export function statusChoices(
  projects: readonly ProjectStatuses[],
  project?: string,
): StatusChoice[] {
  const only = project?.trim().toUpperCase();
  const byName = new Map<string, StatusChoice>();
  for (const entry of projects) {
    if (only && entry.projectKey.toUpperCase() !== only) continue;
    for (const status of entry.statuses) {
      const key = nameKey(status.name);
      const choice = byName.get(key) ?? {
        name: status.name,
        category: status.category,
        ids: [],
        projects: [],
      };
      if (!choice.ids.includes(status.id)) choice.ids.push(status.id);
      if (!choice.projects.includes(entry.projectKey)) {
        choice.projects.push(entry.projectKey);
      }
      byName.set(key, choice);
    }
  }
  return [...byName.values()].sort(
    (a, b) =>
      CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category),
  );
}

/** The ref a pick saves: the id when the name is one status, else the name. */
export const choiceRef = (choice: StatusChoice): StatusRef => ({
  id: choice.ids.length === 1 ? choice.ids[0] : '',
  name: choice.name,
});

/** A saved ref is this choice: by id (survives renames), else by name. */
export const isChoice = (ref: StatusRef, choice: StatusChoice) =>
  ref.id && choice.ids.includes(ref.id)
    ? true
    : nameKey(ref.name) === nameKey(choice.name);

/** Whether a saved ref is the choice keyed `key`. */
export function isStatusKey(
  choices: readonly StatusChoice[],
  ref: StatusRef,
  key: string,
) {
  const choice = choices.find((c) => nameKey(c.name) === key);
  return choice ? isChoice(ref, choice) : nameKey(ref.name) === key;
}

/** The ref for the choice keyed `key`, if the site has it. */
export function statusFromKey(
  choices: readonly StatusChoice[],
  key: string,
): StatusRef | null {
  const choice = choices.find((c) => nameKey(c.name) === key);
  return choice ? choiceRef(choice) : null;
}

/** Every status id's current name. */
export function statusNames(projects: readonly ProjectStatuses[]) {
  const names = new Map<string, string>();
  for (const project of projects) {
    for (const status of project.statuses) names.set(status.id, status.name);
  }
  return names;
}

/** The site's statuses as a rule's saved ones are picked and checked. */
export interface SiteStatuses {
  choices: StatusChoice[];
  /** Status id → its name now. */
  current: ReadonlyMap<string, string>;
  /** The choices' names, by `nameKey`. */
  names: ReadonlySet<string>;
}

export function siteStatuses(
  projects: readonly ProjectStatuses[],
): SiteStatuses {
  const choices = statusChoices(projects);
  return {
    choices,
    current: statusNames(projects),
    names: new Set(choices.map((c) => nameKey(c.name))),
  };
}

/** A saved status that isn't as saved: renamed to `now`, or missing. */
export interface StaleStatus {
  ref: StatusRef;
  now?: string;
}

/**
 * The saved statuses the site has renamed or lacks: by id when saved with
 * one, else by name. Missing ones only once `settled` (the statuses read).
 */
export function staleStatuses(
  refs: readonly StatusRef[],
  site: Pick<SiteStatuses, 'current' | 'names'>,
  settled: boolean,
): StaleStatus[] {
  const stale: StaleStatus[] = [];
  for (const ref of refs) {
    const byName = site.names.has(nameKey(ref.name)) ? ref.name : undefined;
    const now = ref.id ? site.current.get(ref.id) : byName;
    if (now && now !== ref.name) stale.push({ ref, now });
    else if (!now && settled) stale.push({ ref });
  }
  return stale;
}
