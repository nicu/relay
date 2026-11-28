// Issues: moves, comments, links, fields, new issues and drafts. Jira writes
// go through the outbox; a web link added in the app stays local.

import { z } from 'zod';
import { windowOnly } from '../../access';
import { checkedBy, command, mutation, oneOf, typed } from '../../operations';
import { topics } from '../../data/topics';
import type {
  EditableField,
  LinkSide,
  MoveFieldKind,
  MoveOutcome,
  StatusCategory,
} from '../../data/models';
import type { FieldEdit } from '../../data/mutations';
import { isRichFieldId } from '../../rich-fields';
import type { AdfDoc } from '../../rich-text';

export const MOVE_FIELD_KINDS: Record<MoveFieldKind, true> = {
  text: true,
  paragraph: true,
  number: true,
  date: true,
  option: true,
  options: true,
  comment: true,
  other: true,
};

const STATUS_CATEGORIES: Record<StatusCategory, true> = {
  new: true,
  indeterminate: true,
  done: true,
};

export const LINK_SIDES: Record<LinkSide, true> = {
  inward: true,
  outward: true,
};

const EDITABLE_FIELDS: Record<EditableField, true> = {
  summary: true,
  description: true,
  labels: true,
  duedate: true,
  priority: true,
  points: true,
  epic: true,
  sprint: true,
  startDate: true,
  reporter: true,
  fixVersions: true,
};

/**
 * Rich text as the writes take it (Jira's ADF): a `doc` with its nodes, as
 * main tells rich text from Markdown (`type`) and reads it (`content`).
 */
const isAdfDoc = (value: unknown): value is AdfDoc =>
  !!value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  (value as { type?: unknown }).type === 'doc' &&
  Array.isArray((value as { content?: unknown }).content);

/**
 * A field the app edits, or a rich-text one, by name. Its value is checked
 * by main, field by field: MCP and IPC callers send it untyped (a sprint's
 * id as text, '' to clear), as it always took them.
 */
export const isFieldEdit = (value: unknown): value is FieldEdit => {
  if (!value || typeof value !== 'object') return false;
  const { field } = value as { field?: unknown };
  return (
    (typeof field === 'string' && Object.hasOwn(EDITABLE_FIELDS, field)) ||
    isRichFieldId(field)
  );
};

const key = z.string();
const keys = z.array(key);
/** Rich text: ADF, or Markdown. */
const richText = z.union([z.string(), checkedBy(isAdfDoc, 'an ADF document')]);
export const status = z.object({
  id: z.string(),
  name: z.string(),
  category: oneOf(STATUS_CATEGORIES),
});
export const moveFields = z.array(
  z.object({
    id: z.string(),
    /** One the app doesn't know is sent as text, as before (`jiraValue`). */
    kind: oneOf(MOVE_FIELD_KINDS).catch('text'),
    value: z.union([z.string(), z.array(z.string())]),
  }),
);
export const worklog = z.object({
  startedAt: z.number(),
  seconds: z.number(),
  comment: z.string().optional(),
});

export const ISSUE_COMMANDS = {
  /**
   * Moves an issue to a status: one move, asking what the move's screen
   * wants (`asks`: nothing happened); or, to a status several moves away
   * with nothing to answer, along its route (`via`), queued as one change
   * walked in Jira from wherever the issue is then. No route seen: one move.
   */
  'issues.move': command({
    effect: 'jira',
    host: 'main',
    title: 'Move issue',
    input: z.object({
      fields: moveFields.optional(),
      worklog: worklog.optional(),
      key,
      statusId: z.string(),
      logFirst: worklog.optional(),
      /**
       * Answers by the screen's field name or id (an MCP client's, a
       * plugin's), resolved against what Jira asks; `fields` wins.
       */
      named: z
        .record(z.string(), z.union([z.string(), z.array(z.string())]))
        .optional(),
      checked: z.boolean().optional(),
      /** The rule's ask this move approves: resolved with it, back with its undo. */
      approves: z.string().optional(),
    }),
    output: typed<MoveOutcome>(),
  }),
  'issues.sprintChoices': command({
    // What MCP's tools run.
    effect: 'read',
    host: 'main',
    title: 'Sprint choices',
    input: z.object({ key }),
    output: typed<{
      sprints: { id: number; name: string; active: boolean }[];
    }>(),
  }),
};

const issueTopic = ({ key }: { key: string }) => [topics.issue(key)];
const bothIssues = ({ key, otherKey }: { key: string; otherKey: string }) => [
  topics.issue(key),
  topics.issue(otherKey),
];
const draftsTopics = ({ keys }: { keys: string[] }) => [
  ...keys.map((key) => topics.issue(key)),
  topics.list('drafts'),
  topics.list('assigned'),
];

/** A file's bytes, as a window reads them from disk or the clipboard. */
const isBytes = (value: unknown): value is Uint8Array =>
  value instanceof Uint8Array;

const newFile = z.object({
  key,
  id: z.string(),
  name: z.string(),
  type: z.string(),
  data: checkedBy(isBytes, 'a file’s bytes'),
});

export const ISSUE_MUTATIONS = {
  /**
   * Records that the user opened an issue now (local only, never undoable);
   * an issue looked up in Jira stays stored another month from now.
   */
  issueMarkSeen: mutation({
    access: windowOnly('local', 'window'),
    input: z.object({ key }),
    touches: [],
  }),
  /**
   * Attaches a file to an issue, through the outbox: shown at once (from
   * disk), uploaded when online. `id` is the caller's `local:<uuid>`, so
   * rich text can refer to the file before Jira has it.
   */
  issueAttachmentAdd: mutation({
    access: windowOnly('jira', 'files'),
    input: newFile,
    touches: issueTopic,
  }),
  /**
   * Keeps a file pasted or dropped into text being written (a comment, the
   * description), shown in the editor by its id but not attached: it's
   * attached, through the outbox, when text that shows it is saved, and
   * forgotten otherwise. Local only, never undoable.
   */
  issueAttachmentHold: mutation({
    access: windowOnly('jira', 'files'),
    input: newFile,
    touches: [],
  }),
  /**
   * Adds a web link to an issue (local only, never sent to Jira). `url` must
   * be http(s); `title` defaults to the URL's host and path.
   */
  issueLinkAdd: mutation({
    access: 'jira',
    input: z.object({ key, url: z.string(), title: z.string().optional() }),
    touches: issueTopic,
  }),
  /** Removes a link added in the app (`id` as listed, `local:…`, or bare). */
  issueLinkRemove: mutation({
    access: 'jira',
    input: z.object({ key, id: z.string() }),
    touches: issueTopic,
  }),
  /**
   * Links an issue to another in Jira, through the outbox: a link type (by
   * name) and the side `key` is on (`inward`: it reads the inward words,
   * "is blocked by" `otherKey`). Drafts too: it goes once both are in Jira.
   */
  issueRelationAdd: mutation({
    access: 'jira',
    input: z.object({
      key,
      otherKey: key,
      type: z.string(),
      // Anything but `inward` the handler read as outward: so it still does.
      side: oneOf(LINK_SIDES).catch('outward'),
    }),
    touches: bothIssues,
  }),
  /** Removes an issue link (`id` as listed) from both issues, through the outbox. */
  issueRelationRemove: mutation({
    access: 'jira',
    input: z.object({ key, otherKey: key, id: z.string() }),
    touches: bothIssues,
  }),
  /** Comments on an issue (rich text: ADF, or Markdown), through the outbox. */
  issueCommentAdd: mutation({
    access: 'jira',
    input: z.object({ key, body: richText }),
    touches: issueTopic,
  }),
  /** Changes a comment's text (ADF, or Markdown), through the outbox. */
  issueCommentEdit: mutation({
    access: 'jira',
    input: z.object({ key, id: z.string(), body: richText }),
    touches: issueTopic,
  }),
  /** Deletes a comment, through the outbox. */
  issueCommentDelete: mutation({
    // Deletes and drafts, as MCP's tools make them.
    access: 'jira',
    input: z.object({ key, id: z.string() }),
    touches: issueTopic,
  }),
  /**
   * Creates an issue, through the outbox: shown at once under `key`, the
   * caller's temporary key (`NEW-…`, shared/new-issue.ts), which becomes
   * Jira's when it's created. A `D-…` (D-1, D-2) key makes a draft instead: held
   * until `issueDraftPublish`, nothing of it reaching Jira before.
   */
  issueCreate: mutation({
    access: 'jira',
    input: z.object({
      key,
      projectKey: z.string(),
      type: z.object({ id: z.string(), name: z.string() }),
      summary: z.string(),
      description: richText.nullable().optional(),
      assignToMe: z.boolean().optional(),
      epicKey: key.nullable().optional(),
    }),
    touches: ({ key, epicKey, projectKey }) => [
      topics.issue(key),
      topics.list('assigned'),
      topics.list('drafts'),
      ...(epicKey ? [topics.list(`epic:${epicKey}`)] : []),
      topics.list(`project:${projectKey}`),
    ],
  }),
  /**
   * Moves an issue to a status (by id), through the outbox, with what its
   * screen asks for (`fields`, a `worklog`) sent in the same request.
   */
  issueTransition: mutation({
    access: 'jira',
    input: z.object({
      key,
      statusId: z.string(),
      fields: moveFields.optional(),
      worklog: worklog.optional(),
      /**
       * A status several moves away (docs/plans/playbooks.md › Status
       * routes): the statuses passed through on the way, in order.
       */
      via: z.array(status).optional(),
    }),
    touches: issueTopic,
  }),
  /** Assigns an issue to an account, or unassigns it (null), through the outbox. */
  issueAssign: mutation({
    access: 'jira',
    input: z.object({
      key,
      accountId: z.string().nullable(),
      /** Who `accountId` is, when the caller knows (the people menu): shown until Jira answers. */
      person: z
        .object({ name: z.string(), avatarUrl: z.string().optional() })
        .optional(),
    }),
    touches: issueTopic,
  }),
  /**
   * Changes one of an issue's fields, through the outbox: the title, the
   * description (Markdown), labels, the due date (`YYYY-MM-DD`), the priority
   * (by id), the story points, the epic (by key), the sprint (by id;
   * null: the backlog), the start date (`YYYY-MM-DD`), the reporter (an
   * account id, or the person) or the fix versions (version ids); null
   * clears it. A rich-text custom field (`customfield_…`, shared/rich-fields.ts)
   * takes ADF or Markdown, like the description.
   */
  issueSetField: mutation({
    access: 'jira',
    input: z.intersection(
      z.object({ key }),
      checkedBy(isFieldEdit, 'a field the app edits, or a rich-text one'),
    ),
    touches: issueTopic,
  }),
  /**
   * Removes a file from an issue, through the outbox (Jira's, or one not
   * uploaded yet, which is just dropped). Undo puts it back while Jira
   * still has it, or while it was never sent.
   */
  issueAttachmentRemove: mutation({
    access: 'jira',
    input: z.object({ key, id: z.string() }),
    touches: issueTopic,
  }),
  /**
   * Publishes drafts: each goes to Jira as a new issue, its fields with it
   * (docs/data-layer.md › Draft issues). Not undoable: once in Jira it isn't
   * taken back from here; while it waits, the changes list can discard it.
   */
  issueDraftPublish: mutation({
    access: 'jira',
    input: z.object({ keys }),
    touches: draftsTopics,
  }),
  /** Drops drafts and everything under them; undo puts them back. */
  issueDraftDiscard: mutation({
    access: 'draft',
    input: z.object({ keys }),
    touches: draftsTopics,
  }),
};
