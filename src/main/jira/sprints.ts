// A project's open sprints, for the sprint menu: Jira Software's boards
// when the sign-in can read them (an API token can; OAuth needs scopes the
// app doesn't ask for), else the sprints its open issues are in.

import { isApiError } from 'jira.js';
import type { JiraClient } from './client';
import { isRefusal } from './errors';
import { jqlString, searchJql } from './jql';
import {
  isSprintList,
  openSprintDatesOf,
  openSprintOf,
  openSprints,
  withSprint,
  type SprintRef,
} from '../../shared/sprints';

export {
  isSprintList,
  openSprintDatesOf,
  openSprintOf,
  openSprints,
  withSprint,
  type SprintRef,
};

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
      const raw = JSON.parse(row.raw) as { fields?: Record<string, unknown> };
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
