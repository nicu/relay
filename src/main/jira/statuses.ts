import type { StatusCategory } from '../../shared/data/models';
import type { StatusRow } from '../db/statuses';
import type { JiraClient } from './client';

const CATEGORIES: Record<string, StatusCategory> = {
  new: 'new',
  indeterminate: 'indeterminate',
  done: 'done',
};

/**
 * A project's statuses across its issue types, deduplicated, in Jira's
 * order. Needs only browse permission, unlike the workflow APIs.
 */
export async function fetchProjectStatuses(
  client: JiraClient,
  projectKey: string,
): Promise<StatusRow[]> {
  const types = await client.projects.getAllStatuses({
    projectIdOrKey: projectKey,
  });
  const seen = new Map<string, StatusRow>();
  for (const type of types) {
    for (const status of type.statuses ?? []) {
      if (!status.id || seen.has(status.id)) continue;
      const category = (status as { statusCategory?: { key?: string } })
        .statusCategory?.key;
      seen.set(status.id, {
        id: status.id,
        name: status.name ?? status.id,
        category: CATEGORIES[category ?? ''] ?? 'indeterminate',
      });
    }
  }
  return [...seen.values()];
}
