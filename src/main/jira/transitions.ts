// Status and assignee writes, for the outbox (sync/outbox.ts), and the
// moves an issue has from its status, read for the status menu.

import type {
  IssueStatus,
  MoveAsks,
  MoveField,
  MoveFieldKind,
  MoveFieldValue,
  MoveWorklog,
  StatusCategory,
} from '../../shared/data/models';
import { markdownAdf } from '../../shared/markdown-adf';
import { isApiError } from 'jira.js';
import type { JiraClient } from './client';
import { jiraMessage } from './errors';
import { jiraTime } from './worklog-writes';

const CATEGORIES: Record<string, StatusCategory> = {
  new: 'new',
  indeterminate: 'indeterminate',
  done: 'done',
};

/** A field on a transition's screen, as `expand=transitions.fields` gives it. */
interface ScreenFieldDto {
  required?: boolean;
  name?: string;
  hasDefaultValue?: boolean;
  schema?: { type?: string; items?: string; system?: string; custom?: string };
  allowedValues?: { id?: string; name?: string; value?: string }[];
}

interface TransitionDto {
  id?: string;
  isAvailable?: boolean;
  hasScreen?: boolean;
  fields?: Record<string, ScreenFieldDto>;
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
 * Jira won't make this move: sending it again as it is won't help.
 * `no-path`: the workflow doesn't lead there from where the issue is;
 * `refused`: Jira turned the move down (a validator, a condition, a field
 * it wants), in its own words.
 */
export class TransitionRefused extends Error {
  constructor(
    message: string,
    readonly reason: 'no-path' | 'refused',
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = 'TransitionRefused';
  }
}

// Jira's rich-text fields, which REST v3 takes as a document.
const PARAGRAPH_FIELDS = new Set(['description', 'environment']);

const kindOf = (id: string, field: ScreenFieldDto): MoveFieldKind => {
  const schema = field.schema ?? {};
  if (id === 'comment' || schema.system === 'comment') return 'comment';
  if (field.allowedValues?.length)
    return schema.type === 'array' ? 'options' : 'option';
  if (schema.type === 'string')
    return PARAGRAPH_FIELDS.has(schema.system ?? '') ||
      schema.custom?.endsWith(':textarea')
      ? 'paragraph'
      : 'text';
  if (schema.type === 'number') return 'number';
  if (schema.type === 'date') return 'date';
  return 'other';
};

const isWorklog = (id: string, field: ScreenFieldDto) =>
  id === 'worklog' || field.schema?.system === 'worklog';

/**
 * What a transition's screen asks for: its required fields with no default
 * (Jira fills those itself), and its worklog; undefined when nothing.
 */
const asksOf = (transition: TransitionDto): MoveAsks | undefined => {
  if (transition.hasScreen === false || !transition.fields) return undefined;
  const fields: MoveField[] = [];
  let worklog: MoveAsks['worklog'] = null;
  for (const [id, field] of Object.entries(transition.fields)) {
    if (isWorklog(id, field)) {
      worklog = field.required ? 'required' : 'optional';
      continue;
    }
    if (!field.required || field.hasDefaultValue) continue;
    const kind = kindOf(id, field);
    fields.push({
      id,
      name: field.name ?? id,
      kind,
      ...(kind === 'option' || kind === 'options'
        ? {
            options: (field.allowedValues ?? []).flatMap((value) =>
              value.id
                ? [
                    {
                      id: value.id,
                      name: value.name ?? value.value ?? value.id,
                    },
                  ]
                : [],
            ),
          }
        : {}),
    });
  }
  return fields.length || worklog ? { fields, worklog } : undefined;
};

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
 * request (the issue's status, with its transitions expanded). Their screens
 * aren't: a move's is read just before it's made (`fetchMoveAsks`).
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
 * What one move's screen asks for, read just before it's made: that
 * transition alone, with its fields. `offered` false: Jira no longer offers
 * it from where the issue is.
 */
export async function fetchMoveAsks(
  client: JiraClient,
  key: string,
  transitionId: string,
): Promise<{ offered: boolean; asks?: MoveAsks }> {
  const read = (await client.issues.getTransitions({
    issueIdOrKey: key,
    transitionId,
    expand: 'transitions.fields',
  })) as { transitions?: TransitionDto[] };
  const transition = read.transitions?.find(
    (offered) => offered.id === transitionId && offered.isAvailable !== false,
  );
  return transition
    ? { offered: true, asks: asksOf(transition) }
    : { offered: false };
}

/**
 * What a move carries besides its transition: its screen's fields, and time
 * for its Log Work field (a validator may want it logged with the move).
 */
export interface MoveInput {
  fields?: MoveFieldValue[];
  worklog?: MoveWorklog;
}

/**
 * Time as a move's `update.worklog` takes it: `timeSpent` as text (Jira
 * ignores `timeSpentSeconds` there, logging nothing).
 */
const moveWorklog = ({ startedAt, seconds, comment }: MoveWorklog) => ({
  started: jiraTime(startedAt),
  timeSpent: `${Math.max(1, Math.round(seconds / 60))}m`,
  ...(comment?.trim() ? { comment: markdownAdf(comment) } : {}),
});

/** A field's value as Jira takes it, by how the dialog asked for it. */
const jiraValue = ({ kind, value }: MoveFieldValue): unknown => {
  const one = Array.isArray(value) ? (value[0] ?? '') : value;
  switch (kind) {
    case 'paragraph':
      return markdownAdf(one);
    case 'number':
      return Number(one);
    case 'option':
      return { id: one };
    case 'options':
      return (Array.isArray(value) ? value : [value]).map((id) => ({ id }));
    default:
      return one;
  }
};

/** The `fields` and `update` of a transition's request, from a move's input. */
const moveBody = ({ fields = [], worklog }: MoveInput) => {
  const set: Record<string, unknown> = {};
  const update: Record<string, { add: unknown }[]> = {};
  for (const field of fields) {
    if (field.kind === 'other') continue;
    if (field.kind === 'comment') {
      const text = Array.isArray(field.value) ? field.value[0] : field.value;
      if (text?.trim()) update.comment = [{ add: { body: markdownAdf(text) } }];
    } else set[field.id] = jiraValue(field);
  }
  if (worklog) update.worklog = [{ add: moveWorklog(worklog) }];
  return {
    ...(Object.keys(set).length ? { fields: set } : {}),
    ...(Object.keys(update).length ? { update } : {}),
  };
};

/**
 * Moves the issue to a status, with what its screen asks for (`input`) in
 * the same request. With `known` (the transition read for the status it's
 * leaving), one request; otherwise, or when Jira refuses that one, the
 * transitions are read first. Throws `TransitionRefused` when the workflow
 * doesn't lead there from where the issue is, or Jira turns the move down.
 */
export async function transitionTo(
  client: JiraClient,
  key: string,
  status: { id: string; name: string },
  known?: string,
  input: MoveInput = {},
): Promise<void> {
  const body = moveBody(input);
  if (known) {
    try {
      await client.issues.doTransition({
        issueIdOrKey: key,
        transition: { id: known },
        ...body,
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
      'no-path',
    );
  }
  try {
    await client.issues.doTransition({
      issueIdOrKey: key,
      transition: { id: move.transitionId },
      ...body,
    });
  } catch (error) {
    // A condition, a validator or a required field on the transition: Jira's words.
    if (isApiError(error) && error.status >= 400 && error.status < 500)
      throw new TransitionRefused(jiraMessage(error), 'refused', {
        cause: error,
      });
    throw error;
  }
}

/**
 * A status several moves away (docs/plans/playbooks.md › Status routes):
 * from wherever the issue is now along `route` (the statuses passed through,
 * the target last), each move in turn; what the move asks for goes with the
 * last. Moved in Jira meanwhile past a step, it walks on from there. A move
 * Jira refuses stops the walk where it got to, and says so.
 */
export async function walkTo(
  client: JiraClient,
  key: string,
  route: readonly { id: string; name: string }[],
  input: MoveInput = {},
): Promise<void> {
  const { from } = await fetchTransitions(client, key);
  const rest = route.slice(route.findIndex((status) => status.id === from) + 1);
  let at = route.find((status) => status.id === from)?.name;
  for (const [index, status] of rest.entries()) {
    try {
      await transitionTo(
        client,
        key,
        status,
        undefined,
        index === rest.length - 1 ? input : {},
      );
    } catch (error) {
      if (!(error instanceof TransitionRefused) || !at) throw error;
      throw new TransitionRefused(
        `${key} stopped at ${at}, on its way to ${route.at(-1)?.name}: ${error.message}`,
        error.reason,
        { cause: error },
      );
    }
    at = status.name;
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
