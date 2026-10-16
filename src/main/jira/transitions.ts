// Status and assignee writes, for the outbox (sync/outbox.ts), and the
// statuses an issue can move to, read with the issue for the status picker.

import type { IssueStatus, StatusCategory } from '../../shared/data/models';
import type { JiraClient } from './client';

const CATEGORIES: Record<string, StatusCategory> = {
  new: 'new',
  indeterminate: 'indeterminate',
  done: 'done',
};

interface TransitionDto {
  id?: string;
  isAvailable?: boolean;
  to?: { id?: string; name?: string; statusCategory?: { key?: string } };
}

const transitionsOf = async (client: JiraClient, key: string) =>
  ((await client.issues.getTransitions({ issueIdOrKey: key })).transitions ??
    []) as TransitionDto[];

/** The statuses the issue can move to from its current one, in Jira's order. */
export async function fetchTransitions(
  client: JiraClient,
  key: string,
): Promise<IssueStatus[]> {
  const seen = new Map<string, IssueStatus>();
  for (const transition of await transitionsOf(client, key)) {
    const to = transition.to;
    if (!to?.id || transition.isAvailable === false || seen.has(to.id))
      continue;
    seen.set(to.id, {
      id: to.id,
      name: to.name ?? to.id,
      category: CATEGORIES[to.statusCategory?.key ?? ''] ?? 'indeterminate',
    });
  }
  return [...seen.values()];
}

/**
 * Moves the issue to a status through the workflow transition that leads
 * there. Throws, worded for the user, when none does from where it is.
 */
export async function transitionTo(
  client: JiraClient,
  key: string,
  status: { id: string; name: string },
): Promise<void> {
  const transition = (await transitionsOf(client, key)).find(
    (t) => t.to?.id === status.id && t.isAvailable !== false,
  );
  if (!transition?.id) {
    // Already there (moved in Jira meanwhile): nothing to do.
    const issue = await client.issues.getIssue({
      issueIdOrKey: key,
      fields: ['status'],
    });
    const current = (issue.fields as { status?: { id?: string } } | undefined)
      ?.status?.id;
    if (current === status.id) return;
    throw new Error(
      `${key} can’t move to ${status.name} from where it is in its workflow.`,
    );
  }
  await client.issues.doTransition({
    issueIdOrKey: key,
    transition: { id: transition.id },
  });
}

/** Assigns the issue to an account, or unassigns it (null). */
export async function assignIssue(
  client: JiraClient,
  key: string,
  accountId: string | null,
): Promise<void> {
  await client.issues.assignIssue({ issueIdOrKey: key, accountId });
}
