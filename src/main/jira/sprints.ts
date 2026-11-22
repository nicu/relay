// A project's open sprints, for the sprint menu: Jira Software's boards
// when the sign-in can read them (an API token can; OAuth needs scopes the
// app doesn't ask for), else the sprints its open issues are in.

import { isApiError } from 'jira.js';
import type { JiraClient } from './client';
import { isRefusal } from './errors';
import { jqlString, searchJql } from './jql';

/**
 * A sprint as the app keeps it, and the sprint field's value in a field
 * edit: `sprintId` null is the backlog (no open sprint).
 */
export interface SprintRef {
  sprintId: number | null;
  name: string;
  /** `active` or `future`. */
  state?: string;
}

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields =>
  !!value && typeof value === 'object' && !Array.isArray(value);

/** One of Jira's sprint objects (the field's or the Agile API's). */
function sprintRef(value: unknown): SprintRef | null {
  if (!isObject(value)) return null;
  const id = Number(value.id);
  if (!Number.isFinite(id) || typeof value.name !== 'string') return null;
  return {
    sprintId: id,
    name: value.name,
    state: String(value.state ?? '').toLowerCase(),
  };
}

const isOpen = (sprint: SprintRef) =>
  sprint.state === 'active' || sprint.state === 'future';

/** True for the sprint field's value: a list of Jira's sprint objects. */
export function isSprintList(value: unknown): value is unknown[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every((item) => isObject(item) && 'state' in item && 'name' in item)
  );
}

/** The open sprint (active, else future) in a sprint field's value; else none. */
export function openSprintOf(value: unknown): SprintRef | null {
  const sprints = (Array.isArray(value) ? value : [])
    .map(sprintRef)
    .filter((sprint): sprint is SprintRef => !!sprint && isOpen(sprint));
  return (
    sprints.find((sprint) => sprint.state === 'active') ?? sprints[0] ?? null
  );
}

/** The open sprint's start and end days (YYYY-MM-DD), as far as Jira set them. */
export function openSprintDatesOf(value: unknown): {
  start?: string;
  end?: string;
} {
  const open = openSprintOf(value);
  const found = (Array.isArray(value) ? value : []).find(
    (item) => isObject(item) && Number(item.id) === open?.sprintId,
  ) as Fields | undefined;
  const day = (date: unknown) =>
    typeof date === 'string' && /^\d{4}-\d{2}-\d{2}/.test(date)
      ? date.slice(0, 10)
      : undefined;
  return { start: day(found?.startDate), end: day(found?.endDate) };
}

/**
 * The sprint field's value with the issue moved to `to` (none: the
 * backlog): the closed sprints it was in stay, as Jira keeps them.
 */
export function withSprint(value: unknown, to: SprintRef): unknown[] {
  const closed = (Array.isArray(value) ? value : []).filter((item) => {
    const sprint = sprintRef(item);
    return !sprint || !isOpen(sprint);
  });
  return to.sprintId === null
    ? closed
    : [...closed, { id: to.sprintId, name: to.name, state: to.state }];
}

/** Open sprints, active first, then by name; each once. */
export function openSprints(values: unknown[]): SprintRef[] {
  const seen = new Map<number, SprintRef>();
  for (const value of values) {
    const sprint = sprintRef(value);
    if (sprint?.sprintId != null && isOpen(sprint))
      seen.set(sprint.sprintId, sprint);
  }
  return [...seen.values()].sort(
    (a, b) =>
      Number(b.state === 'active') - Number(a.state === 'active') ||
      a.name.localeCompare(b.name, undefined, { numeric: true }),
  );
}

interface Page<T> {
  values?: T[];
  isLast?: boolean;
}

/** The open sprints of a project's scrum boards (Jira Software). */
async function boardSprints(
  client: JiraClient,
  projectKey: string,
): Promise<SprintRef[]> {
  const boards = await client.sendRequest<Page<{ id: number }>>({
    url: '/rest/agile/1.0/board',
    searchParams: { projectKeyOrId: projectKey, type: 'scrum', maxResults: 50 },
  });
  const found: unknown[] = [];
  for (const board of boards.values ?? []) {
    const page = await client.sendRequest<Page<unknown>>({
      url: `/rest/agile/1.0/board/${board.id}/sprint`,
      searchParams: { state: 'active,future', maxResults: 50 },
    });
    found.push(...(page.values ?? []));
  }
  return openSprints(found);
}

/** The open sprints a project's issues are in (an empty sprint is missed). */
async function issueSprints(
  client: JiraClient,
  projectKey: string,
  field: string,
): Promise<SprintRef[]> {
  const rows = await searchJql(
    client,
    `project = ${jqlString(projectKey)} AND sprint in (openSprints(), futureSprints())`,
    200,
    [field],
  );
  return openSprints(
    rows.flatMap((row) => {
      const raw = JSON.parse(row.raw) as { fields?: Fields };
      const value = raw.fields?.[field];
      return Array.isArray(value) ? value : [];
    }),
  );
}

/** A project's open sprints, from its boards, else from its issues. */
export async function fetchOpenSprints(
  client: JiraClient,
  projectKey: string,
  field: string,
): Promise<SprintRef[]> {
  try {
    return await boardSprints(client, projectKey);
  } catch (error) {
    // Not allowed (401 is how a scope the sign-in hasn't says it) or no Jira
    // Software: the issues' sprints. Any failure throws.
    if (!isRefusal(error) && !(isApiError(error) && error.status === 401))
      throw error;
    return issueSprints(client, projectKey, field);
  }
}
