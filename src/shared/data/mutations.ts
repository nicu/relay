import type { Person } from './models';
import type { z } from 'zod';
import type { Effect, WindowOnly } from '../access';
import { parseInput, type SpecsOf } from '../operations';
import { TIMER_MUTATIONS } from '../features/timers/operations';
import { CONVERSATION_MUTATIONS } from '../features/conversations/operations';
import { DECISION_MUTATIONS } from '../features/decisions/operations';
import { INBOX_MUTATIONS } from '../features/inbox/operations';
import { ISSUE_MUTATIONS } from '../features/issues/operations';
import { RELEASE_MUTATIONS } from '../features/releases/operations';
import { RULE_MUTATIONS } from '../features/rules/operations';
import { SKILL_MUTATIONS } from '../features/skills/operations';
import { WORKLOG_MUTATIONS } from '../features/worklogs/operations';
import { CAPTURE_MUTATIONS } from '../features/browser/operations';
import { ERROR_MUTATIONS } from '../features/errors/operations';
import { PLAYBOOK_MUTATIONS } from '../features/playbooks/operations';
import {
  changeSetApplyMutation,
  REVIEW_MUTATIONS,
} from '../features/review/operations';
import { TRIAGE_MUTATIONS } from '../features/triage/operations';
// The write registry: each mutation's params and the topics it changes. Main
// implements every entry (src/main/data/mutations.ts); renderers call them by
// name through write hooks. Inbox mutations are local-only state: they never
// reach Jira. Jira writes (`issueCommentAdd`, `issueTransition`,
// `issueAssign`) go through the outbox. Which writes are undoable, and how, is
// decided in main (docs/data-layer.md › Undo).

import type { RichFieldId } from '../rich-fields';
import type { AdfDoc } from '../rich-text';
import { type Topic } from './topics';
import type { EditableField } from './models';

/** The fields the app edits (issueSetField). */
export type { EditableField };

/**
 * What `issueSetField` takes for each field, before main shapes it as the
 * field keeps it (docs/data-layer.md › Field edits): a choice by its id or
 * key, a day as `YYYY-MM-DD`, labels as a list or one string split on spaces
 * and commas. Null clears it.
 */
export interface FieldInputs {
  summary: string;
  description: string | AdfDoc | null;
  labels: string[] | string;
  duedate: string | null;
  startDate: string | null;
  /** The priority's id. */
  priority: string | null;
  points: number | null;
  /** The epic's key. */
  epic: string | null;
  /** The sprint's id; null: the backlog. */
  sprint: number | null;
  /** An account id, or the person. */
  reporter: string | Person | null;
  /** The versions' ids. */
  fixVersions: string[] | null;
}

/** One field and its value: a field the app edits, or a rich-text one (ADF or Markdown). */
export type FieldEdit =
  | { [F in EditableField]: { field: F; value: FieldInputs[F] } }[EditableField]
  | { field: RichFieldId; value: string | AdfDoc | null };

interface Spec<P> {
  params: P;
}

/** One change-set operation as the write it makes (`changeSetApply`). */
export interface ChangeSetCall {
  opId: string;
  mutation: Exclude<MutationName, 'changeSetApply'>;
  params: unknown;
  /** The draft key an `issueCreate` makes. */
  draftKey?: string;
}

/**
 * Applies a change set: each of `calls` (an operation resolved to a
 * write, `changes.apply` does it) as its own mutation, the set marked
 * applied with how each went. Recorded, one undo step that also puts the
 * set back waiting for review; drafts it made are discarded by the undo.
 *
 * The one mutation whose type is written here: its calls name the other
 * mutations (`ChangeSetCall`), so its type can't be inferred from a
 * definition the registry's own type is made of. Its schema and topics are
 * defined like the rest (`changeSetApplyMutation`, review's feature).
 */
interface SelfNamingMutations {
  changeSetApply: Spec<{
    id: string;
    calls: ChangeSetCall[];
    /** Operations already refused while resolving, with why. */
    refused: { opId: string; error: string }[];
  }>;
}

/** Every feature's mutation definitions (`src/shared/features/*`), parsed at every door. */
const DEFINED_MUTATIONS = {
  ...CAPTURE_MUTATIONS,
  ...ERROR_MUTATIONS,
  ...PLAYBOOK_MUTATIONS,
  ...REVIEW_MUTATIONS,
  ...TRIAGE_MUTATIONS,
  ...TIMER_MUTATIONS,
  ...CONVERSATION_MUTATIONS,
  ...DECISION_MUTATIONS,
  ...INBOX_MUTATIONS,
  ...ISSUE_MUTATIONS,
  ...RELEASE_MUTATIONS,
  ...RULE_MUTATIONS,
  ...SKILL_MUTATIONS,
  ...WORKLOG_MUTATIONS,
};

export type MutationMap = SelfNamingMutations &
  SpecsOf<typeof DEFINED_MUTATIONS>;
export type MutationName = keyof MutationMap;
export type MutationParams<M extends MutationName> = MutationMap[M]['params'];

/** `changeSetApply`, its set's topic and each stored call's own. */
const CHANGE_SET_APPLY = changeSetApplyMutation((call) =>
  mutationTopics(call.mutation, call.params as never),
);

/** Every mutation's definition, by name. */
export const MUTATION_DEFINITIONS: Record<
  MutationName,
  { input: z.ZodType; touches: unknown; access: Effect | WindowOnly }
> = { ...DEFINED_MUTATIONS, changeSetApply: CHANGE_SET_APPLY };

/** What each mutation touches: fixed, or from its params (one issue's topic). */
export const MUTATION_TOPICS = Object.fromEntries(
  Object.entries(MUTATION_DEFINITIONS).map(([name, definition]) => [
    name,
    definition.touches,
  ]),
) as {
  [M in MutationName]: Topic[] | ((params: MutationParams<M>) => Topic[]);
};

/** The topics a mutation with these params touches. */
export function mutationTopics<M extends MutationName>(
  mutation: M,
  params: MutationParams<M>,
): Topic[] {
  const touched = MUTATION_TOPICS[mutation] as
    | Topic[]
    | ((params: MutationParams<M>) => Topic[]);
  return typeof touched === 'function' ? touched(params) : touched;
}

/** How a renderer asks for a write. */
export interface MutateOptions {
  /**
   * `false` for writes the user did not ask for directly (marking an item
   * read because it was opened): they never reach the undo stack. Default true.
   */
  undoable?: boolean;
}

export function isMutationName(value: unknown): value is MutationName {
  return typeof value === 'string' && Object.hasOwn(MUTATION_TOPICS, value);
}

/**
 * Params from outside typed code (IPC, a plugin, a stored MCP request), as
 * the mutation's: parsed with its schema (`parseInput`), throwing what was
 * wrong.
 */
export function paramsOfMutation<M extends MutationName>(
  mutation: M,
  params: unknown,
): MutationParams<M> {
  return parseInput(
    mutation,
    MUTATION_DEFINITIONS[mutation].input,
    params,
  ) as MutationParams<M>;
}
