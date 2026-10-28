// The write registry: each mutation's params and the topics it changes. Main
// implements every entry (src/main/data/mutations.ts); renderers call them by
// name through write hooks. Inbox mutations are local-only state: they never
// reach Jira. Jira writes (`issueCommentAdd`, `issueTransition`,
// `issueAssign`) go through the outbox. Which writes are undoable, and how, is
// decided in main (docs/data-layer.md › Undo).

import type { RepoChoice } from '../assistant';
import type { ContextPart } from '../conversations';
import type { MailLinkTarget } from '../mail';
import type { Recipe } from '../recipes';
import type { RichFieldId } from '../rich-fields';
import type { AdfDoc } from '../rich-text';
import type { SnoozeCondition } from './inbox';
import type { LinkSide, MoveFieldValue, MoveWorklog } from './models';
import type { Rule, StatusRef } from '../rules/model';
import { topics, type Topic } from './topics';

/** The fields the app edits (issueSetField). */
export type EditableField =
  | 'summary'
  | 'description'
  | 'labels'
  | 'duedate'
  | 'priority'
  | 'points'
  | 'epic'
  | 'sprint'
  | 'startDate'
  | 'reporter'
  | 'fixVersions';

interface Spec<P> {
  params: P;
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
  }>;
  /** Assigns an issue to an account, or unassigns it (null), through the outbox. */
  issueAssign: Spec<{ key: string; accountId: string | null }>;
  /**
   * Changes one of an issue's fields, through the outbox: the title, the
   * description (Markdown), labels, the due date (`YYYY-MM-DD`), the priority
   * (by id), the story points, the epic (by key), the sprint (by id;
   * null: the backlog), the start date (`YYYY-MM-DD`), the reporter (an
   * account id, or the person) or the fix versions (version ids); null
   * clears it. A rich-text custom field (`customfield_…`, shared/rich-fields.ts)
   * takes ADF or Markdown, like the description.
   */
  issueSetField: Spec<{
    key: string;
    field: EditableField | RichFieldId;
    value:
      | string
      | string[]
      | number
      | AdfDoc
      | { id: string; name: string; avatarUrl?: string }
      | null;
  }>;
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
  /** Deletes one of the user's worklogs, through the outbox. */
  worklogDelete: Spec<{ id: string }>;
  /**
   * Makes timesheet drafts from the activity signals for the working days
   * from `from` up to `to` (YYYY-MM-DD, `to` not included; days to come left
   * out), replacing the drafts there. Local only, undoable.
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

  // Assistant recipes (local only, undoable; docs/assistant.md)
  /** Adds a recipe (its id made by the caller) at the end of the list. */
  recipeCreate: Spec<{ recipe: Recipe }>;
  /** Updates an existing recipe; an unknown id is skipped (a late autosave). */
  recipeSave: Spec<{ recipe: Recipe }>;
  recipeDelete: Spec<{ ids: string[] }>;
  /** Copies a recipe right below it, under `newId`. */
  recipeDuplicate: Spec<{ id: string; newId: string }>;
  /** The whole list's new order, by id. */
  recipeReorder: Spec<{ ids: string[] }>;
  /** Puts back every default as shipped: missing ones return, changed ones reset. */
  recipeRestoreDefaults: Spec<Record<string, never>>;
  /** Removes every default recipe (Start clean); the user's own stay. */
  recipeStartClean: Spec<Record<string, never>>;
  /** Adds or replaces recipes from an imported file, by id; only `ids` of them when given. */
  recipesImport: Spec<{ recipes: Recipe[]; ids?: string[] }>;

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
  /** Discards a draft, or brings a discarded one back (`draft`). */
  messageDraftState: Spec<{ id: string; state: 'draft' | 'discarded' }>;
  /** Dismisses an answer's rule card, or brings a dismissed one back. */
  messageRuleState: Spec<{ id: string; state: 'proposed' | 'dismissed' }>;

  // Mail (docs/plans/email.md › Linking): local only, never in Jira.
  /** Confirms a thread's suggested link (tier 2 or 3). */
  mailLinkConfirm: Spec<MailLinkTarget>;
  /** Dismisses a thread's link or suggestion; it doesn't come back. */
  mailLinkDismiss: Spec<MailLinkTarget>;
  /** Links a thread to an issue the user picked (`mail.link`). */
  mailLinkAdd: Spec<{ threadId: string; key: string }>;
  /**
   * Done on a thread (`mail.markDone`): its Inbox item and open action end
   * through its newest message; a later one brings them back.
   */
  mailMarkDone: Spec<{ threadId: string }>;
  /**
   * A draft issue (`D-…`, the caller's key from `issues.newDraftKey`) made
   * from a thread and linked to it, as `issueCreate` makes one; undo
   * discards it. `mail.createIssue`, and a rule's Create issue proposal.
   */
  mailIssueDraft: Spec<{
    threadId: string;
    key: string;
    projectKey: string;
    type: { id: string; name: string };
    summary: string;
    description?: string | null;
    epicKey?: string | null;
  }>;
  /**
   * A message rule's proposal (`ask:…`) runs as the user's own action: the
   * draft published, the comment posted, the link confirmed, the issue
   * moved or its field set, through the outbox. `key`: the issue it changes
   * (the item's), for the topics. Undoable but a publish.
   */
  mailProposalApprove: Spec<{ id: string; key: string }>;
  /** Drops a proposal; a Create issue's draft is discarded with it. Undoable. */
  mailProposalDismiss: Spec<{ id: string; key: string }>;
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
  ruleReorder: [topics.rules()],
  ruleDuplicate: [topics.rules()],
  ruleReset: [topics.rules(), topics.inbox()],
  rulesImport: [topics.rules(), topics.inbox()],
  ruleReplaceStatus: [topics.rules(), topics.inbox()],
  rulesResort: [topics.rules(), topics.inbox()],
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
  issueCreate: ({ key, epicKey }) => [
    topics.issue(key),
    topics.list('assigned'),
    topics.list('drafts'),
    ...(epicKey ? [topics.list(`epic:${epicKey}`)] : []),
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
  worklogDelete: [],
  worklogDraftsGenerate: [topics.drafts()],
  // The worklogs' weeks are announced by the outbox.
  worklogDraftsAccept: [topics.drafts()],
  worklogDraftsDiscard: [topics.drafts()],
  worklogDraftsAdd: [topics.drafts()],
  mcpRequestApprove: [topics.inbox(), topics.rules()],
  mcpRequestDeny: [topics.inbox()],
  recipeCreate: [topics.recipes()],
  recipeSave: [topics.recipes()],
  recipeDelete: [topics.recipes()],
  recipeDuplicate: [topics.recipes()],
  recipeReorder: [topics.recipes()],
  recipeRestoreDefaults: [topics.recipes()],
  recipeStartClean: [topics.recipes()],
  recipesImport: [topics.recipes()],
  conversationUpdate: [topics.conversations()],
  conversationDelete: [topics.conversations()],
  messageDraftEdit: [topics.conversations()],
  messageDraftState: [topics.conversations()],
  messageRuleState: [topics.conversations()],
  messageDelete: [topics.conversations()],
  mailLinkConfirm: [topics.mail()],
  mailLinkDismiss: [topics.mail()],
  mailLinkAdd: [topics.mail()],
  mailMarkDone: [topics.inbox(), topics.mail()],
  mailIssueDraft: ({ key, epicKey }) => [
    topics.mail(),
    topics.issue(key),
    topics.list('assigned'),
    topics.list('drafts'),
    ...(epicKey ? [topics.list(`epic:${epicKey}`)] : []),
  ],
  mailProposalApprove: ({ key }) => proposalTopics(key),
  mailProposalDismiss: ({ key }) => proposalTopics(key),
};

/** What deciding a proposal touches: Inbox, mail, and its issue's lists. */
function proposalTopics(key: string): Topic[] {
  return [
    topics.inbox(),
    topics.mail(),
    topics.list('drafts'),
    topics.list('assigned'),
    ...(key ? [topics.issue(key)] : []),
  ];
}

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
