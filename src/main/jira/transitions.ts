// Status and assignee writes, for the outbox (sync/outbox.ts), and the
// moves an issue has from its status, read for the status menu.

import type { IssueStatus, StatusCategory } from '../../shared/data/models';
import { isApiError } from 'jira.js';
import type { JiraClient } from './client';
import { jiraMessage } from './errors';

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

/** A move the workflow offers from a status: its transition, and where it leads. */
export interface TransitionMove {
  transitionId: string;
  to: IssueStatus;
}

/** The moves an issue had from a status, as read (`from`: that status's id). */
export interface TransitionSet {
  from: string;
  moves: TransitionMove[];
}

/**
 * Jira won't make this move (the workflow doesn't lead there from where the
 * issue is, or a condition stops it): sending it again won't help.
 */
export class TransitionRefused extends Error {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = 'TransitionRefused';
  }
}

const movesOf = (transitions: TransitionDto[] | undefined) => {
  const seen = new Map<string, TransitionMove>();
  for (const transition of transitions ?? []) {
    const to = transition.to;
    if (
      !transition.id ||
      !to?.id ||
      transition.isAvailable === false ||
      seen.has(to.id)
    )
      continue;
    seen.set(to.id, {
      transitionId: transition.id,
      to: {
        id: to.id,
        name: to.name ?? to.id,
        category: CATEGORIES[to.statusCategory?.key ?? ''] ?? 'indeterminate',
      },
    });
  }
  return [...seen.values()];
};

/**
 * The moves the issue has from its current status, and that status: one
 * request (the issue's status, with its transitions expanded).
 */
export async function fetchTransitions(
  client: JiraClient,
  key: string,
): Promise<TransitionSet> {
  const issue = (await client.issues.getIssue({
    issueIdOrKey: key,
    fields: ['status'],
    expand: 'transitions',
  })) as {
    fields?: { status?: { id?: string } };
    transitions?: TransitionDto[];
  };
  return {
    from: issue.fields?.status?.id ?? '',
    moves: movesOf(issue.transitions),
  };
}

/**
 * Moves the issue to a status. With `known` (the transition read for the
 * status it's leaving), one request; otherwise, or when Jira refuses that
 * one, the transitions are read first. Throws `TransitionRefused` when the
 * workflow doesn't lead there from where the issue is.
 */
export async function transitionTo(
  client: JiraClient,
  key: string,
  status: { id: string; name: string },
  known?: string,
): Promise<void> {
  if (known) {
    try {
      await client.issues.doTransition({
        issueIdOrKey: key,
        transition: { id: known },
      });
      return;
    } catch (error) {
      // Stale (the workflow or the issue moved since): look it up below.
      if (!isApiError(error) || error.status >= 500) throw error;
    }
  }
  const { from, moves } = await fetchTransitions(client, key);
  // Already there (moved in Jira meanwhile): nothing to do.
  if (from === status.id) return;
  const move = moves.find((m) => m.to.id === status.id);
  if (!move) {
    throw new TransitionRefused(
      `The workflow doesn’t lead from where ${key} is to ${status.name}.`,
    );
  }
  try {
    await client.issues.doTransition({
      issueIdOrKey: key,
      transition: { id: move.transitionId },
    });
  } catch (error) {
    // A condition or a required field on the transition: Jira's words.
    if (isApiError(error) && error.status >= 400 && error.status < 500)
      throw new TransitionRefused(jiraMessage(error), { cause: error });
    throw error;
  }
}

/** Assigns the issue to an account, or unassigns it (null). */
export async function assignIssue(
  client: JiraClient,
  key: string,
  accountId: string | null,
): Promise<void> {
  await client.issues.assignIssue({ issueIdOrKey: key, accountId });
}
