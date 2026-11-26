import type { Face, IssueStatus, Person } from './models';
import type { DecisionSource } from '../decisions';
import type { TimerOrigin, TimerSource } from '../timers';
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
import type { LinkSide, MoveFieldValue, MoveWorklog } from './models';
import type { Rule, StatusRef } from '../rules/model';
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

export interface MutationMap {
  /** Marks items read up to their newest event. */
  inboxMarkRead: Spec<{ ids: string[] }>;
  /**
   * Marks items unread: all of each item, or from one event on (`from`, the
   * event's time, for a single item).
   */
  inboxMarkUnread: Spec<{ ids: string[]; from?: number }>;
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
   * Adds a rule (its id is made by the caller) at the top of the list.
   * `apply`: also re-decides the stored changes (docs/rules.md › Saving:
   * stored changes), in the same undo step.
   */
  ruleCreate: Spec<{ rule: Rule; apply?: boolean }>;
  /**
   * Updates an existing rule; an unknown id is skipped, so a late autosave
   * can't bring back a rule that was deleted or undone. Editor autosaves pass
   * `undoable: false`.
   */
  /** `apply`: also re-decide the stored changes, in the same undo step. */
  ruleSave: Spec<{ rule: Rule; apply?: boolean }>;
  ruleDelete: Spec<{ ids: string[] }>;
  /** Turns rules on or off (`enabled` absent: flips each). */
  ruleToggle: Spec<{ ids: string[]; enabled?: boolean }>;
  /** The whole list's new order, by id. */
  ruleReorder: Spec<{ ids: string[] }>;
  /** Copies a rule right below it, under `newId`. */
  ruleDuplicate: Spec<{ id: string; newId: string }>;
  /** Puts a built-in rule back as shipped. */
  ruleReset: Spec<{ id: string }>;
  /**
   * Adds or replaces rules from an imported file, by id; only `ids` of them
   * when given. Statuses are resolved against this Jira site.
   */
  rulesImport: Spec<{ rules: Rule[]; ids?: string[] }>;
  /** Replaces a status in every rule but `except` (the editor's "also change it"). */
  ruleReplaceStatus: Spec<{ from: StatusRef; to: StatusRef; except?: string }>;
  /**
   * Re-check Inbox: re-decides the stored changes with the saved rules (no
   * side effects): what no rule sends to Inbox any more leaves it.
   */
  rulesResort: Spec<Record<string, never>>;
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
   * Adds a web link to an issue (local only, never sent to Jira). `url` must
   * be http(s); `title` defaults to the URL's host and path.
   */
  issueLinkAdd: Spec<{ key: string; url: string; title?: string }>;
  /** Removes a link added in the app (`id` as listed, `local:…`, or bare). */
  issueLinkRemove: Spec<{ key: string; id: string }>;
  /**
   * Links an issue to another in Jira, through the outbox: a link type (by
   * name) and the side `key` is on (`inward`: it reads the inward words,
   * "is blocked by" `otherKey`). Drafts too: it goes once both are in Jira.
   */
  issueRelationAdd: Spec<{
    key: string;
    otherKey: string;
    type: string;
    side: LinkSide;
  }>;
  /** Removes an issue link (`id` as listed) from both issues, through the outbox. */
  issueRelationRemove: Spec<{ key: string; otherKey: string; id: string }>;
  /** Comments on an issue (rich text: ADF, or Markdown), through the outbox. */
  issueCommentAdd: Spec<{ key: string; body: string | AdfDoc }>;
  /**
   * Creates an issue, through the outbox: shown at once under `key`, the
   * caller's temporary key (`NEW-…`, shared/new-issue.ts), which becomes
   * Jira's when it's created. A `D-…` (D-1, D-2) key makes a draft instead: held
   * until `issueDraftPublish`, nothing of it reaching Jira before.
   */
  issueCreate: Spec<{
    key: string;
    projectKey: string;
    type: { id: string; name: string };
    summary: string;
    description?: string | AdfDoc | null;
    assignToMe?: boolean;
    epicKey?: string | null;
  }>;
  /**
   * Publishes drafts: each goes to Jira as a new issue, its fields with it
   * (docs/data-layer.md › Draft issues). Not undoable: once in Jira it isn't
   * taken back from here; while it waits, the changes list can discard it.
   */
  issueDraftPublish: Spec<{ keys: string[] }>;
  /** Drops drafts and everything under them; undo puts them back. */
  issueDraftDiscard: Spec<{ keys: string[] }>;
  /** Changes a comment's text (ADF, or Markdown), through the outbox. */
  issueCommentEdit: Spec<{ key: string; id: string; body: string | AdfDoc }>;
  /** Deletes a comment, through the outbox. */
  issueCommentDelete: Spec<{ key: string; id: string }>;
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
   * Removes a file from an issue, through the outbox (Jira's, or one not
   * uploaded yet, which is just dropped). Undo puts it back while Jira
   * still has it, or while it was never sent.
   */
  issueAttachmentRemove: Spec<{ key: string; id: string }>;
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
   * Moves an issue to a status (by id), through the outbox, with what its
   * screen asks for (`fields`, a `worklog`) sent in the same request.
   */
  issueTransition: Spec<{
    key: string;
    statusId: string;
    fields?: MoveFieldValue[];
    worklog?: MoveWorklog;
    /**
     * A status several moves away (docs/plans/playbooks.md › Status
     * routes): the statuses passed through on the way, in order.
     */
    via?: IssueStatus[];
  }>;
  /** Assigns an issue to an account, or unassigns it (null), through the outbox. */
  issueAssign: Spec<{
    key: string;
    accountId: string | null;
    /** Who `accountId` is, when the caller knows (the people menu): shown until Jira answers. */
    person?: Face;
  }>;
  /**
   * Changes one of an issue's fields, through the outbox: the title, the
   * description (Markdown), labels, the due date (`YYYY-MM-DD`), the priority
   * (by id), the story points, the epic (by key), the sprint (by id;
   * null: the backlog), the start date (`YYYY-MM-DD`), the reporter (an
   * account id, or the person) or the fix versions (version ids); null
   * clears it. A rich-text custom field (`customfield_…`, shared/rich-fields.ts)
   * takes ADF or Markdown, like the description.
   */
  issueSetField: Spec<{ key: string } & FieldEdit>;
  /** Logs time on an issue (start epoch ms, seconds, comment), through the outbox. */
  worklogAdd: Spec<{
    key: string;
    startedAt: number;
    seconds: number;
    comment?: string;
  }>;
  /** Changes one of the user's worklogs, through the outbox. */
  worklogEdit: Spec<{
    id: string;
    startedAt: number;
    seconds: number;
    comment?: string;
  }>;
  /**
   * Moves one of the user's worklogs to a new start, or changes how long it
   * runs (a drag on the Timesheet), keeping the rest; through the outbox.
   */
  worklogMove: Spec<{ id: string; startedAt?: number; seconds?: number }>;
  /** Deletes one of the user's worklogs, through the outbox. */
  worklogDelete: Spec<{ id: string }>;
  /**
   * Makes timesheet drafts from the activity signals for the working days
   * from `from` up to `to` (YYYY-MM-DD, `to` not included; days to come left
   * out), replacing the drafts there. Local only, undoable.
   */
  /**
   * Create drafts: the working days' gaps filled from activity, around the
   * drafts the user set and the timers' entries (docs/plans/playbooks.md ›
   * Timers).
   */
  worklogDraftsGenerate: Spec<{ from: string; to: string }>;
  /**
   * Logs these drafts as worklogs (through the outbox) and drops them;
   * `change` (one draft) logs it as edited, on its issue when it had none.
   * Drafts naming no issue are left without one. Undoable.
   */
  worklogDraftsAccept: Spec<{
    ids: string[];
    change?: {
      key: string;
      startedAt: number;
      seconds: number;
      comment?: string;
    };
  }>;
  /** Drops these drafts. Local only, undoable. */
  worklogDraftsDiscard: Spec<{ ids: string[] }>;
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
  /**
   * Adds drafts as given (an agent's, for time no activity shows): each on
   * its issue, from its start, its length rounded to the worklog step,
   * with why it's there. Local only, undoable.
   */
  worklogDraftsAdd: Spec<{
    drafts: {
      key: string;
      startedAt: number;
      seconds: number;
      reason?: string;
    }[];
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
  /**
   * Records a decision on an epic. `id` is the caller's (made once, so redo
   * puts back the same row). From a comment, who and when default to its
   * author and time; else when defaults to now.
   */
  decisionAdd: Spec<{
    id?: string;
    epicKey: string;
    text: string;
    /** Epoch ms. */
    decidedAt?: number;
    decidedBy?: Person | null;
    source?: DecisionSource | null;
  }>;
  /** Changes a decision's text, date or who decided; what's left out stays. */
  decisionEdit: Spec<{
    id: string;
    text?: string;
    decidedAt?: number;
    decidedBy?: Person | null;
  }>;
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

  // Timers (local only, undoable; docs/plans/playbooks.md › Timers): one
  // entry per issue per day.
  /**
   * Starts an issue's timer: its entry for today runs again from `at` (now),
   * or a new one starts. `id` is the caller's for a new entry (made once,
   * so redo puts back the same row). `stopOthers`: the others stop (Switch).
   */
  timerStart: Spec<{
    id?: string;
    key: string;
    /** Epoch ms; default now. */
    at?: number;
    source?: TimerSource;
    /** Where it was started from (the sidebar, an issue's header…). */
    from?: TimerOrigin;
    stopOthers?: boolean;
  }>;
  /** Stops running entries: what ran since they started is added to them. */
  timerStop: Spec<{ ids: string[]; at?: number }>;
  /**
   * Sets an entry's start or the time it holds (a drag, the dialog). A
   * running one keeps running from the time it now holds.
   */
  timerAdjust: Spec<{ id: string; startedAt?: number; seconds?: number }>;
  /** Drops entries and the time they hold. */
  timerDiscard: Spec<{ ids: string[] }>;
  /** Takes an issue's entry for today off the sidebar (×), until it runs again. */
  timerHide: Spec<{ key: string }>;
  /**
   * Time the user forgot to time: added to the issue's entry for that day
   * (its start the earlier one), or a new entry.
   */
  timerAdd: Spec<{
    id?: string;
    key: string;
    startedAt: number;
    seconds: number;
  }>;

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
  /** Adds a skill (its id made by the caller) at the end of the list. */
  skillCreate: Spec<{ skill: Skill }>;
  /** Updates an existing skill; an unknown id is skipped (deleted meanwhile). */
  skillSave: Spec<{ skill: Skill }>;
  skillDelete: Spec<{ ids: string[] }>;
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
  /**
   * Deletes conversations with their messages (a running turn is stopped).
   * `reopen`: the chat to open on the Assistant page when it's undone (the
   * page's own delete, so undo puts you back on it).
   */
  conversationDelete: Spec<{ ids: string[]; reopen?: string }>;
  /** Replaces a draft's text, or a plain answer's (Edit). */
  messageDraftEdit: Spec<{ id: string; text: string }>;
  /** Removes an answer from its conversation (a plain answer's Discard). */
  messageDelete: Spec<{ id: string }>;

  // A release's notes (local only, undoable; release readiness)
  /** Sets one line of a release's notes; null puts the issue's summary back. */
  releaseNoteEdit: Spec<{
    project: string;
    release: string;
    key: string;
    text: string | null;
  }>;
  /** Discards a draft, or brings a discarded one back (`draft`). */
  messageDraftState: Spec<{ id: string; state: 'draft' | 'discarded' }>;
  /** Dismisses an answer's rule card, or brings a dismissed one back. */
  messageRuleState: Spec<{ id: string; state: 'proposed' | 'dismissed' }>;
}

export type MutationName = keyof MutationMap;
export type MutationParams<M extends MutationName> = MutationMap[M]['params'];

/** What a mutation touches: fixed, or from its params (one issue's topic). */
export const MUTATION_TOPICS: {
  [M in MutationName]: Topic[] | ((params: MutationParams<M>) => Topic[]);
} = {
  inboxMarkRead: [topics.inbox()],
  inboxMarkUnread: [topics.inbox()],
  inboxMarkAll: [topics.inbox()],
  inboxClear: [topics.inbox()],
  inboxClearAll: [topics.inbox()],
  inboxSnooze: [topics.inbox()],
  inboxWake: [topics.inbox()],
  ruleCreate: [topics.rules(), topics.inbox()],
  ruleSave: [topics.rules(), topics.inbox()],
  ruleDelete: [topics.rules(), topics.inbox()],
  ruleToggle: [topics.rules(), topics.inbox()],
  ruleReorder: [topics.rules(), topics.inbox()],
  ruleDuplicate: [topics.rules(), topics.inbox()],
  ruleReset: [topics.rules(), topics.inbox()],
  rulesImport: [topics.rules(), topics.inbox()],
  ruleReplaceStatus: [topics.rules(), topics.inbox()],
  rulesResort: [topics.rules(), topics.inbox()],
  ruleAskDismiss: [topics.inbox()],
  issueMarkSeen: [],
  issueLinkAdd: ({ key }) => [topics.issue(key)],
  issueLinkRemove: ({ key }) => [topics.issue(key)],
  issueRelationAdd: ({ key, otherKey }) => [
    topics.issue(key),
    topics.issue(otherKey),
  ],
  issueRelationRemove: ({ key, otherKey }) => [
    topics.issue(key),
    topics.issue(otherKey),
  ],
  issueCommentAdd: ({ key }) => [topics.issue(key)],
  issueCommentEdit: ({ key }) => [topics.issue(key)],
  issueCreate: ({ key, epicKey, projectKey }) => [
    topics.issue(key),
    topics.list('assigned'),
    topics.list('drafts'),
    ...(epicKey ? [topics.list(`epic:${epicKey}`)] : []),
    topics.list(`project:${projectKey}`),
  ],
  issueDraftPublish: ({ keys }) => [
    ...keys.map((key) => topics.issue(key)),
    topics.list('drafts'),
    topics.list('assigned'),
  ],
  issueDraftDiscard: ({ keys }) => [
    ...keys.map((key) => topics.issue(key)),
    topics.list('drafts'),
    topics.list('assigned'),
  ],
  issueCommentDelete: ({ key }) => [topics.issue(key)],
  issueAttachmentAdd: ({ key }) => [topics.issue(key)],
  issueAttachmentHold: [],
  issueAttachmentRemove: ({ key }) => [topics.issue(key)],
  issueTransition: ({ key }) => [topics.issue(key)],
  issueAssign: ({ key }) => [topics.issue(key)],
  issueSetField: ({ key }) => [topics.issue(key)],
  // Their weeks are announced by the outbox, which knows the rows.
  worklogAdd: [],
  worklogEdit: [],
  worklogMove: [],
  worklogDelete: [],
  worklogDraftsGenerate: [topics.drafts()],
  // The worklogs' weeks are announced by the outbox.
  worklogDraftsAccept: [topics.drafts(), topics.timers()],
  worklogDraftsDiscard: [topics.drafts()],
  worklogDraftsMove: [topics.drafts()],
  worklogDraftsPin: [topics.drafts()],
  worklogDraftsAdd: [topics.drafts()],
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
  decisionAdd: [topics.decisions()],
  decisionEdit: [topics.decisions()],
  decisionRemove: [topics.decisions()],
  playbookSave: [topics.playbooks()],
  playbookDelete: [topics.playbooks()],
  playbookReorder: [topics.playbooks()],
  playbooksImport: [topics.playbooks()],
  captureDelete: [topics.captures()],
  errorDelete: [topics.errors()],
  errorsClear: [topics.errors()],
  timerStart: [topics.timers(), topics.drafts()],
  timerStop: [topics.timers(), topics.drafts()],
  timerAdjust: [topics.timers(), topics.drafts()],
  timerDiscard: [topics.timers(), topics.drafts()],
  timerHide: [topics.timers()],
  timerAdd: [topics.timers(), topics.drafts()],
  triageDismiss: [topics.triage(), topics.list('triage')],
  skillCreate: [topics.skills()],
  skillSave: [topics.skills()],
  skillDelete: [topics.skills()],
  skillDuplicate: [topics.skills()],
  skillReorder: [topics.skills()],
  skillRestoreDefaults: [topics.skills()],
  skillStartClean: [topics.skills()],
  skillsImport: [topics.skills()],
  conversationUpdate: [topics.conversations()],
  conversationDelete: [topics.conversations()],
  messageDraftEdit: [topics.conversations()],
  messageDraftState: [topics.conversations()],
  messageRuleState: [topics.conversations()],
  messageDelete: [topics.conversations()],
  releaseNoteEdit: [topics.releases()],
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
 * Params from outside typed code (IPC, a stored MCP request) taken as the mutation's.
 * Only their shape is checked before (`isParams`) and each mutation checks its
 * own fields, so this is the one place they're taken on trust.
 */
export const paramsOfMutation = <M extends MutationName>(
  _mutation: M,
  params: unknown,
) => params as MutationParams<M>;
