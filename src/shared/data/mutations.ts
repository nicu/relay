import type { Person } from './models';
import type { z } from 'zod';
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
import type { Playbook } from '../playbooks';
import type { TriageKind } from '../triage/suggest';
// The write registry: each mutation's params and the topics it changes. Main
// implements every entry (src/main/data/mutations.ts); renderers call them by
// name through write hooks. Inbox mutations are local-only state: they never
// reach Jira. Jira writes (`issueCommentAdd`, `issueTransition`,
// `issueAssign`) go through the outbox. Which writes are undoable, and how, is
// decided in main (docs/data-layer.md › Undo).

import type { RepoChoice } from '../assistant';
import type { ContextPart } from '../conversations';
import type { Skill } from '../skills';
import type { RichFieldId } from '../rich-fields';
import type { AdfDoc } from '../rich-text';
import type { SnoozeCondition } from './inbox';
import type { StatusRef } from '../rules/model';
import { topics, type Topic } from './topics';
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

interface LegacyMutationMap {
  /** Marks every listed (not snoozed) item read, or unread. */
  inboxMarkAll: Spec<{ read: boolean }>;
  /** Clears items until something new happens on them. */
  inboxClear: Spec<{ ids: string[]; how: 'done' | 'dismissed' }>;
  /** Marks every listed (not snoozed) item done, or only the read ones. */
  inboxClearAll: Spec<{ onlyRead?: boolean }>;
  /** Hides items until a time or a condition, whichever is given. */
  inboxSnooze: Spec<{
    ids: string[];
    until?: number;
    condition?: SnoozeCondition;
  }>;
  /** Brings snoozed items back now. */
  inboxWake: Spec<{ ids: string[] }>;

  /**
   * Updates an existing rule; an unknown id is skipped, so a late autosave
   * can't bring back a rule that was deleted or undone. Editor autosaves pass
   * `undoable: false`.
   */
  /** Copies a rule right below it, under `newId`. */
  ruleDuplicate: Spec<{ id: string; newId: string }>;
  /** Puts a built-in rule back as shipped. */
  ruleReset: Spec<{ id: string }>;
  /** Replaces a status in every rule but `except` (the editor's "also change it"). */
  ruleReplaceStatus: Spec<{ from: StatusRef; to: StatusRef; except?: string }>;
  /**
   * Dismisses a rule's Jira action waiting in the review: nothing is
   * written. Local only, undoable (the review opens on it again).
   */
  ruleAskDismiss: Spec<{ id: string }>;
  /**
   * Records that the user opened an issue now (local only, never undoable);
   * an issue looked up in Jira stays stored another month from now.
   */
  issueMarkSeen: Spec<{ key: string }>;
  /**
   * Attaches a file to an issue, through the outbox: shown at once (from
   * disk), uploaded when online. `id` is the caller's `local:<uuid>`, so
   * rich text can refer to the file before Jira has it.
   */
  issueAttachmentAdd: Spec<{
    key: string;
    id: string;
    name: string;
    type: string;
    data: Uint8Array;
  }>;
  /**
   * Keeps a file pasted or dropped into text being written (a comment, the
   * description), shown in the editor by its id but not attached: it's
   * attached, through the outbox, when text that shows it is saved, and
   * forgotten otherwise. Local only, never undoable.
   */
  issueAttachmentHold: Spec<{
    key: string;
    id: string;
    name: string;
    type: string;
    data: Uint8Array;
  }>;
  /**
   * Makes timesheet drafts from the activity signals for the working days
   * from `from` up to `to` (YYYY-MM-DD, `to` not included; days to come left
   * out), replacing the drafts there. Local only, undoable.
   */
  /**
   * Moves a draft to a new start (its day with it), or changes how long it
   * runs, its length rounded to the worklog step. Local only, undoable.
   */
  /**
   * Pins drafts (generating again and Auto-fit leave them as they are) or
   * unpins them (both may change them again). Local only, undoable.
   */
  worklogDraftsPin: Spec<{ ids: string[]; pinned: boolean }>;
  worklogDraftsMove: Spec<{
    id: string;
    startedAt?: number;
    seconds?: number;
  }>;
  /** Runs an MCP client's waiting write as the user's action. */
  mcpRequestApprove: Spec<{ id: string }>;
  /** Discards an MCP client's waiting write. */
  mcpRequestDeny: Spec<{ id: string }>;
  /**
   * Dismisses a change set waiting for review: nothing of it is written.
   * Local only, undoable (docs/plans/change-sets.md).
   */
  changeSetDismiss: Spec<{ id: string }>;
  /**
   * Applies a change set: each of `calls` (an operation resolved to a
   * write, `changes.apply` does it) as its own mutation, the set marked
   * applied with how each went. Recorded, one undo step that also puts the
   * set back waiting for review; drafts it made are discarded by the undo.
   */
  changeSetApply: Spec<{
    id: string;
    calls: ChangeSetCall[];
    /** Operations already refused while resolving, with why. */
    refused: { opId: string; error: string }[];
  }>;

  // An epic's decision record (local only, undoable; docs/plans/decision-record.md)
  decisionRemove: Spec<{ id: string }>;

  // Playbooks (local only, undoable; docs/plans/playbooks.md › Playbooks).
  /** Adds a playbook, or replaces the one with its id (checked: none may run itself). */
  playbookSave: Spec<{ playbook: Playbook }>;
  playbookDelete: Spec<{ id: string }>;
  /** Puts the playbooks in this order (their ids). */
  playbookReorder: Spec<{ ids: string[] }>;
  /** Adds the chosen playbooks of a file (`ids`; none: all), each replacing the one with its id. */
  playbooksImport: Spec<{ playbooks: Playbook[]; ids?: string[] }>;

  // Captures (local files, undoable; docs/plans/browser-bridge.md › Captures).
  /** Sets captures aside; undo brings them back; the Trash has them once Relay quits. */
  captureDelete: Spec<{ ids: string[] }>;

  // The error log (local only, undoable; docs/data-layer.md › Error log).
  /** Drops these errors; undo puts them back as they were. */
  errorDelete: Spec<{ ids: number[] }>;
  /** Drops every error kept now; undo puts them back. */
  errorsClear: Spec<Record<string, never>>;

  // Timers: src/shared/features/timers/operations.ts.

  // Triage's suggestions (local only, undoable; docs/plans/triage-suggestions.md)
  /** Dismisses a suggestion: that value never returns for that issue. */
  triageDismiss: Spec<{
    key: string;
    kind: TriageKind;
    value: string;
    /** What it read as ("Refunds v2"), for the toast and Settings. */
    label?: string;
  }>;

  // Assistant skills (local only, undoable; docs/assistant.md)
  /** Copies a skill right below it, under `newId`. */
  skillDuplicate: Spec<{ id: string; newId: string }>;
  /** The whole list's new order, by id. */
  skillReorder: Spec<{ ids: string[] }>;
  /** Puts back every default as shipped: missing ones return, changed ones reset. */
  skillRestoreDefaults: Spec<Record<string, never>>;
  /** Removes every default skill (Start clean); the user's own stay. */
  skillStartClean: Spec<Record<string, never>>;
  /** Adds or replaces skills from an imported file, by id; only `ids` of them when given. */
  skillsImport: Spec<{ skills: Skill[]; ids?: string[] }>;

  // Assistant conversations (local only, undoable)
  /** Renames, picks repositories, or changes the context chips. */
  conversationUpdate: Spec<{
    id: string;
    title?: string;
    repos?: RepoChoice;
    context?: ContextPart[];
  }>;
  /** Replaces a draft's text, or a plain answer's (Edit). */
  messageDraftEdit: Spec<{ id: string; text: string }>;
  /** Removes an answer from its conversation (a plain answer's Discard). */
  messageDelete: Spec<{ id: string }>;

  // A release's notes (local only, undoable; release readiness)
  /** Discards a draft, or brings a discarded one back (`draft`). */
  messageDraftState: Spec<{ id: string; state: 'draft' | 'discarded' }>;
  /** Dismisses an answer's rule card, or brings a dismissed one back. */
  messageRuleState: Spec<{ id: string; state: 'proposed' | 'dismissed' }>;
}

/**
 * Every feature's mutation definitions (`src/shared/features/*`), parsed at
 * every door; the rest are still in the hand-written tables, until their
 * feature moves.
 */
const DEFINED_MUTATIONS = {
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

export type MutationMap = LegacyMutationMap & SpecsOf<typeof DEFINED_MUTATIONS>;
export type MutationName = keyof MutationMap;
export type MutationParams<M extends MutationName> = MutationMap[M]['params'];

/** What a mutation touches: fixed, or from its params (one issue's topic). */
const LEGACY_MUTATION_TOPICS: {
  [M in keyof LegacyMutationMap]:
    | Topic[]
    | ((params: MutationParams<M>) => Topic[]);
} = {
  inboxMarkAll: [topics.inbox()],
  inboxClear: [topics.inbox()],
  inboxClearAll: [topics.inbox()],
  inboxSnooze: [topics.inbox()],
  inboxWake: [topics.inbox()],
  ruleDuplicate: [topics.rules(), topics.inbox()],
  ruleReset: [topics.rules(), topics.inbox()],
  ruleReplaceStatus: [topics.rules(), topics.inbox()],
  ruleAskDismiss: [topics.inbox()],
  issueMarkSeen: [],
  issueAttachmentAdd: ({ key }) => [topics.issue(key)],
  issueAttachmentHold: [],
  // Their weeks are announced by the outbox, which knows the rows.
  // The worklogs' weeks are announced by the outbox.
  worklogDraftsMove: [topics.drafts()],
  worklogDraftsPin: [topics.drafts()],
  // And the stored call's own topics, which main reads from the request
  // (data/mcp-mutations.ts, `MutationImpl.topics`).
  mcpRequestApprove: [topics.requests()],
  mcpRequestDeny: [topics.requests()],
  changeSetDismiss: [topics.changes()],
  changeSetApply: ({ calls }) => [
    topics.changes(),
    ...calls.flatMap((call) =>
      mutationTopics(call.mutation, call.params as never),
    ),
  ],
  decisionRemove: [topics.decisions()],
  playbookSave: [topics.playbooks()],
  playbookDelete: [topics.playbooks()],
  playbookReorder: [topics.playbooks()],
  playbooksImport: [topics.playbooks()],
  captureDelete: [topics.captures()],
  errorDelete: [topics.errors()],
  errorsClear: [topics.errors()],
  triageDismiss: [topics.triage(), topics.list('triage')],
  skillDuplicate: [topics.skills()],
  skillReorder: [topics.skills()],
  skillRestoreDefaults: [topics.skills()],
  skillStartClean: [topics.skills()],
  skillsImport: [topics.skills()],
  conversationUpdate: [topics.conversations()],
  messageDraftEdit: [topics.conversations()],
  messageDraftState: [topics.conversations()],
  messageRuleState: [topics.conversations()],
  messageDelete: [topics.conversations()],
};

/** What each mutation touches. */
export const MUTATION_TOPICS = {
  ...LEGACY_MUTATION_TOPICS,
  ...Object.fromEntries(
    Object.entries(DEFINED_MUTATIONS).map(([name, definition]) => [
      name,
      definition.touches,
    ]),
  ),
} as {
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
 * the mutation's: one its feature defines is parsed with its schema
 * (`parseInput`, throwing what was wrong); one not yet moved is taken on
 * trust, after `isParams` checked its shape, each mutation checking its own
 * fields.
 */
export function paramsOfMutation<M extends MutationName>(
  mutation: M,
  params: unknown,
): MutationParams<M> {
  const definition = (
    DEFINED_MUTATIONS as Partial<Record<MutationName, { input: z.ZodType }>>
  )[mutation];
  return (
    definition ? parseInput(mutation, definition.input, params) : params
  ) as MutationParams<M>;
}
