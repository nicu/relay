// Changes the user made, on their way to Jira (docs/data-layer.md › Outbox).
// A mutation calls `enqueue`: the op's effect lands in the local rows and the
// op in `outbox`, in one transaction. The worker pushes each issue's ops in
// order while online; every sync write puts pending ops back over Jira's copy
// (`reapply`). Electron-free: features/outbox.ts drives it.

import { isApiError, isRateLimitError } from 'jira.js';
import type {
  OutboxEntry,
  OutboxKind,
  OutboxStatus,
  SyncMarkers,
} from '../../shared/data/outbox';
import type {
  Issue,
  IssueLinkType,
  IssueStatus,
  LinkSide,
} from '../../shared/data/models';
import { otherSide, relationOf } from '../../shared/issue-relations';
import type { JiraAccount } from '../../shared/jira-connection';
import { formatDuration, isoDate, startOfWeek } from '../../shared/calendar';
import { epicList } from '../../shared/data/queries';
import { topics, type Topic } from '../../shared/data/topics';
import type { AdfDoc } from '../../shared/rich-text';
import { isRichFieldId } from '../../shared/rich-fields';
import { transaction, type Database } from '../db/database';
import type {
  IssueAttachmentRow,
  IssueCommentRow,
  IssueDetailsRepository,
  IssueWorklogRow,
} from '../db/issue-details';
import {
  attachmentMediaId,
  deleteAttachment,
  uploadAttachment,
} from '../jira/attachment-writes';
import { toAttachmentRow, type AttachmentDto } from '../jira/issue-details';
import type { IssueRepository, IssueRow } from '../db/issues';
import type { NewOutboxOp, OutboxOp, OutboxRepository } from '../db/outbox';
import type { WorklogRepository, WorklogRow } from '../db/worklogs';
import type { JiraClient } from '../jira/client';
import {
  addComment,
  deleteComment,
  recentComments,
  updateComment,
} from '../jira/comments';
import {
  editField,
  isSprintValue,
  readField,
  sameFieldValue,
  toJira,
  type FieldValue,
} from '../jira/issue-edits';
import {
  isDraftIssueKey,
  isLocalIssueKey,
  newIssueKey,
} from '../../shared/new-issue';
import {
  createIssueLink,
  deleteIssueLink,
  findIssueLink,
  type LinkRequest,
} from '../jira/issue-links';
import { jiraMessage } from '../jira/errors';
import { withSprint } from '../jira/sprints';
import {
  assignIssue,
  TransitionRefused,
  transitionTo,
  type MoveInput,
} from '../jira/transitions';
import { createIssue, findCreated } from '../jira/issue-create';
import {
  addWorklog,
  deleteWorklog,
  updateWorklog,
  worklogsSince,
  type WorklogFields,
} from '../jira/worklog-writes';
import type { WorklogDto } from '../jira/worklogs';
import { mapLimit } from '../jira/worklogs';
import { adfMarkdown } from '../../shared/adf';

/** Issues pushed at once. */
const CONCURRENCY = 4;
/** Backoff after a retryable failure: doubles per attempt, up to the cap. */
const BACKOFF_FIRST = 15_000;
const BACKOFF_MAX = 30 * 60_000;
/** A comment found in Jira this long before its op was made can't be it. */
const CLOCK_SKEW = 5 * 60_000;

/**
 * A `transition` op's payload and base: the status, as the row stores it;
 * the payload also what the move's screen asked for, sent with it.
 */
export type TransitionPayload = IssueStatus & MoveInput;

/** An `assign` op's payload and base: the assignee, or null for nobody. */
export type AssignPayload = JiraAccount | null;

/** Ops whose later change replaces the earlier one while it waits. */
const MERGED: ReadonlySet<OutboxKind> = new Set([
  'transition',
  'assign',
  'field',
]);

/** Two values of a merged op are the same change. */
const sameValue = (kind: OutboxKind, target: string, a: unknown, b: unknown) =>
  kind === 'field'
    ? sameFieldValue(target, a as FieldValue, b as FieldValue)
    : kind === 'transition'
      ? (a as TransitionPayload | null)?.id ===
        (b as TransitionPayload | null)?.id
      : ((a as AssignPayload)?.id ?? null) ===
        ((b as AssignPayload)?.id ?? null);

/** One issue's raw payload's `fields`, as stored. */
function rawFieldsOf(issues: IssueRepository, key: string) {
  try {
    const raw = JSON.parse(issues.row(key)?.raw ?? '{}') as {
      fields?: Record<string, unknown>;
    };
    return raw.fields ?? {};
  } catch {
    return {};
  }
}

/** Rewrites one issue's row and its raw payload's `fields`. */
function patchRow(
  issues: IssueRepository,
  key: string,
  change: (row: IssueRow, fields: Record<string, unknown>) => void,
) {
  const row = issues.row(key);
  if (!row) return;
  let raw: { fields?: Record<string, unknown> } = {};
  try {
    raw = JSON.parse(row.raw) as typeof raw;
  } catch {
    // Unreadable: the columns still change.
  }
  const fields = { ...raw.fields };
  const next = { ...row };
  change(next, fields);
  issues.putRow({ ...next, raw: JSON.stringify({ ...raw, fields }) });
}

const setStatus = (
  issues: IssueRepository,
  key: string,
  status: TransitionPayload | null,
) =>
  status &&
  patchRow(issues, key, (row, fields) => {
    row.status_id = status.id;
    row.status_name = status.name;
    row.status_category = status.category;
    fields.status = {
      ...(fields.status as object | undefined),
      id: status.id,
      name: status.name,
      statusCategory: { key: status.category },
    };
  });

const setAssignee = (
  issues: IssueRepository,
  key: string,
  person: AssignPayload,
) =>
  patchRow(issues, key, (row, fields) => {
    row.assignee_id = person?.id ?? null;
    fields.assignee = person
      ? {
          accountId: person.id,
          displayName: person.name,
          avatarUrls: person.avatarUrl ? { '48x48': person.avatarUrl } : {},
        }
      : null;
  });

/** A worklog the app is logging: what its local row shows until Jira has it. */
export interface WorklogAddPayload extends WorklogFields {
  issueSummary: string;
  epic: { key: string; summary: string } | null;
  /** Who logs it: the user, as the issue's Worklogs tab shows them. */
  author?: JiraAccount | null;
}

/**
 * A deleted worklog as stored before: its Week row and its issue's row
 * (either may be absent: a week never synced, details never read).
 */
export interface WorklogDeleteBase {
  row: WorklogRow | null;
  issueRow: IssueWorklogRow | null;
}

/** Two worklog values are the same change. */
const sameFields = (a: WorklogFields, b: WorklogFields | null) =>
  !!b &&
  a.startedAt === b.startedAt &&
  a.seconds === b.seconds &&
  (a.comment?.trim() || null) === (b.comment?.trim() || null);

/** The week (local Monday) a worklog started in, which keeps its row. */
export const worklogWeek = (startedAt: number) =>
  startOfWeek(isoDate(new Date(startedAt)));

/** Jira's value moved since the op was made: the user decides. */
class FieldConflict extends Error {
  constructor(readonly theirs: FieldValue) {
    super('Changed in Jira since you edited it.');
  }
}

/** What a field edit says in the list of changes. */
function fieldLabel(field: string, value: FieldValue, custom: string | null) {
  const text = (v: FieldValue) => {
    if (v === null || v === '') return 'none';
    if (Array.isArray(v)) {
      return (
        v
          .map((item) => (typeof item === 'string' ? item : item.name))
          .join(', ') || 'none'
      );
    }
    if (typeof v !== 'object') return String(v);
    if ('name' in v) return v.name;
    return 'summary' in v ? v.summary : 'text';
  };
  switch (field) {
    case 'summary':
      return `Title: “${excerpt(String(value ?? ''))}”`;
    case 'description':
      return 'Description edited';
    case 'labels':
      return `Labels: ${text(value)}`;
    case 'duedate':
      return value ? `Due ${value}` : 'Due date removed';
    case 'priority':
      return `Priority: ${text(value)}`;
    case 'parent':
      return value && typeof value === 'object' && 'summary' in value
        ? `Epic: ${value.summary}`
        : 'Epic removed';
    case 'reporter':
      return `Reporter: ${text(value)}`;
    case 'fixVersions':
      return `Fix versions: ${text(value)}`;
    default:
      if (isSprintValue(value))
        return value.sprintId === null
          ? 'Moved to the backlog'
          : `Sprint: ${value.name}`;
      // A rich-text field (Testing instructions), like the description.
      if (value && typeof value === 'object' && 'type' in value)
        return `${custom ?? 'Field'} edited`;
      return `${custom ?? field}: ${text(value)}`;
  }
}

/** A stored comment's text, as an edit's `base`. */
function commentText(row: IssueCommentRow | null): CommentEditPayload {
  let adf: AdfDoc | undefined;
  try {
    adf = row?.body_adf ? (JSON.parse(row.body_adf) as AdfDoc) : undefined;
  } catch {
    adf = undefined;
  }
  return { body: row?.body_md ?? '', adf };
}

/** A comment's first words, on one line, for the list of changes. */
const excerpt = (text: string, max = 48) => {
  const line = text.replace(/\s+/g, ' ').trim();
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
};

/** A comment the app is adding: what its local row shows until Jira has it. */
export interface CommentAddPayload {
  /** As Markdown, for the local row (and finding it again in Jira). */
  body: string;
  /** As Jira takes it; absent on ops made before rich text was kept. */
  adf?: AdfDoc;
  author: JiraAccount | null;
}

/** A comment edit's new text (and, as `base`, the text it replaced). */
export interface CommentEditPayload {
  body: string;
  adf?: AdfDoc;
}

interface Deps {
  db: Database;
  outbox: OutboxRepository;
  issueDetails: IssueDetailsRepository;
  issues: IssueRepository;
  worklogs: WorklogRepository;
  client: () => JiraClient | null | undefined;
  online: () => boolean;
  /** Resolves once the issue's refresh in flight, if any, has settled. */
  settled: (key: string) => Promise<void>;
  /** Reads the issue from Jira again, whatever its freshness. */
  refresh: (key: string) => Promise<void>;
  /**
   * These issues' rows or ops changed (local writes, pushes, failures), and
   * any other topics they touch (a worklog's weeks).
   */
  changed: (keys: string[], topics?: Topic[]) => void;
  isOfflineError: (error: unknown) => boolean;
  /** The signed-in user's account id ("Assigned to you"). */
  me: () => string | null;
  /** The Jira site's address, for links to uploaded files. */
  siteUrl: () => string | null;
  /** Files added in the app, on disk until uploaded (by their local id). */
  files: PendingFiles;
  /** An issue created in the app got its Jira key (tabs, pages follow it). */
  renamed?: (from: string, to: string) => void;
  /** Drafts discarded: their tabs close. */
  discarded?: (keys: string[]) => void;
  /**
   * A status move Jira won't make: it was undone (the issue is back where it
   * was); says so, with Jira's reason.
   */
  moveRefused?: (
    op: OutboxOp,
    message: string,
    reason: TransitionRefused['reason'],
  ) => void;
  /** What a custom field is called in the list of changes ("Points"). */
  fieldName?: (id: string) => string | null;
  now?: () => number;
}

/** A node of Jira's rich text, as resolveMedia walks it. */
interface AdfNode {
  type: string;
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
  marks?: unknown[];
  text?: string;
}

/** A file added in the app, kept on disk until Jira has it. */
export interface PendingFiles {
  read(localId: string): Uint8Array | null;
  /** Uploaded: an image moves into the attachment cache as Jira's id. */
  settle(localId: string, jiraId: string, image: boolean): void;
}

/** An `issue.create` op's payload: the issue as the app shows it until Jira has it. */
export interface IssueCreatePayload {
  projectKey: string;
  type: { id: string; name: string };
  /** Its first status (the project's first To do), until Jira says. */
  status: IssueStatus;
  summary: string;
  description: AdfDoc | null;
  assignee: JiraAccount | null;
  reporter: JiraAccount | null;
  epic: { key: string; summary: string } | null;
  /**
   * Other fields, by Jira field id, in the app's shapes: a draft's, set
   * before it was published (folded in, so Jira gets them on creation).
   */
  fields?: Record<string, FieldValue>;
}

/** Fields a draft's edits go to Jira with on creation; the rest as edits after. */
const foldsIntoCreate = (field: string) =>
  field !== 'description' && !isRichFieldId(field);

/** An `attachment.add` op's payload: the file as the Attachments list shows it. */
export interface AttachmentAddPayload {
  name: string;
  type: string;
  size: number;
  author: JiraAccount | null;
}

/** An issue on a link, as the link shows it until Jira's copy is read. */
export interface RelationRef {
  key: string;
  summary: string;
  status: IssueStatus;
  type: string | null;
}

/**
 * A `relation.add` op's payload, and a `relation.delete`'s (and its base):
 * the link from the op's issue, on `side`, to `other`.
 */
export interface RelationPayload {
  type: IssueLinkType;
  side: LinkSide;
  other: RelationRef;
}

/** An issue as a link to it shows it, from its stored row. */
export function relationRef(
  issues: Pick<IssueRepository, 'row'>,
  key: string,
): RelationRef {
  const row = issues.row(key);
  return {
    key,
    summary: row?.summary ?? '',
    status: {
      id: row?.status_id ?? '',
      name: row?.status_name ?? 'Unknown',
      category: row?.status_category ?? 'indeterminate',
    },
    type: row?.issue_type ?? null,
  };
}

/** The files added in the app (`local:` ids) that rich text shows. */
function localMediaIds(value: unknown): Set<string> {
  const ids = new Set<string>();
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    if (Array.isArray(node)) return node.forEach(walk);
    const { type, attrs } = node as {
      type?: unknown;
      attrs?: { id?: unknown };
    };
    if (
      type === 'media' &&
      typeof attrs?.id === 'string' &&
      attrs.id.startsWith('local:')
    )
      ids.add(attrs.id);
    for (const child of Object.values(node)) walk(child);
  };
  walk(value);
  return ids;
}

/** The other issue a relation op links the op's issue to. */
const relationOther = (op: Pick<OutboxOp, 'kind' | 'payload'>) =>
  op.kind === 'relation.add' || op.kind === 'relation.delete'
    ? ((op.payload as RelationPayload | null)?.other.key ?? null)
    : null;

/** What one kind of op does locally, and how it reaches Jira. */
interface KindImpl {
  label(op: OutboxOp): string;
  /** Writes the op's effect into the local rows; safe to run again. */
  apply(op: OutboxOp): void;
  /** Puts back what `apply` changed (discard, cancel). */
  revert(op: OutboxOp): void;
  /** Topics besides the issue's that it changes (a worklog's weeks). */
  topics?(op: Pick<OutboxOp, 'target' | 'payload' | 'base'>): Topic[];
  /** Sends it; on success, settles the local rows with Jira's answer. */
  push(client: JiraClient, op: OutboxOp): Promise<void>;
  /**
   * After an uncertain attempt (the request may have reached Jira): finds the
   * op's result in Jira and settles it; false when it isn't there.
   */
  adopt?(client: JiraClient, op: OutboxOp): Promise<boolean>;
}

/** The words a change carries that a discard would lose. */
function copyTextOf(op: OutboxOp): string | undefined {
  const payload = op.payload as { body?: unknown; comment?: unknown } | null;
  const text =
    op.kind === 'comment.add' || op.kind === 'comment.edit'
      ? payload?.body
      : op.kind === 'worklog.add' || op.kind === 'worklog.edit'
        ? payload?.comment
        : undefined;
  return typeof text === 'string' && text.trim() ? text : undefined;
}

export class Outbox {
  private readonly now: () => number;
  private readonly kinds: Record<OutboxKind, KindImpl>;
  /** Ops whose last attempt may have reached Jira: look before sending again. */
  private readonly uncertain = new Set<number>();
  private paused = false;
  private draining: Promise<void> | null = null;
  private again = false;
  private urgent = false;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly deps: Deps) {
    this.now = deps.now ?? Date.now;
    // The app quit mid-request: those may be in Jira already.
    for (const id of deps.outbox.resetPushing()) this.uncertain.add(id);
    const { issueDetails, issues, outbox, worklogs } = deps;

    // The comment the app shows until Jira has it.
    const localComment = (op: OutboxOp): IssueCommentRow => {
      const payload = op.payload as CommentAddPayload;
      return {
        id: op.target,
        issue_key: op.issueKey,
        author_id: payload.author?.id ?? null,
        author_name: payload.author?.name ?? null,
        author_avatar: payload.author?.avatarUrl ?? null,
        body_md: payload.body,
        body_adf: payload.adf ? JSON.stringify(payload.adf) : null,
        created_at: op.createdAt,
        updated_at: op.createdAt,
      };
    };
    // A comment's text changed in place (`at`: when, for its "edited").
    const setCommentBody = (
      id: string,
      text: CommentEditPayload,
      at?: number,
    ) => {
      const row = issueDetails.commentRow(id);
      if (row) {
        issueDetails.putComment({
          ...row,
          body_md: text.body,
          body_adf: text.adf ? JSON.stringify(text.adf) : null,
          updated_at: at ?? row.updated_at,
        });
      }
    };
    // Jira has it: its row replaces the local one, and later ops follow it.
    const settleComment = (op: OutboxOp, row: IssueCommentRow) =>
      transaction(deps.db, () => {
        issueDetails.removeComment(op.target);
        issueDetails.putComment(row);
        outbox.mapId(op.target, row.id);
        outbox.remove(op.id);
        outbox.retarget(op.issueKey, op.target, row.id);
        this.reapply([op.issueKey]);
      });

    // A worklog's local row, and its fields changed in place.
    const localWorklog = (op: OutboxOp): WorklogRow => {
      const payload = op.payload as WorklogAddPayload;
      return {
        id: op.target,
        week: worklogWeek(payload.startedAt),
        issue_key: op.issueKey,
        issue_summary: payload.issueSummary,
        epic_key: payload.epic?.key ?? null,
        epic_summary: payload.epic?.summary ?? null,
        started_at: payload.startedAt,
        seconds: payload.seconds,
        comment: payload.comment?.trim() || null,
        raw: '{}',
      };
    };
    // The same worklog on the issue's Worklogs tab.
    const localIssueWorklog = (op: OutboxOp): IssueWorklogRow => {
      const payload = op.payload as WorklogAddPayload;
      return {
        id: op.target,
        issue_key: op.issueKey,
        author_id: payload.author?.id ?? null,
        author_name: payload.author?.name ?? null,
        author_avatar: payload.author?.avatarUrl ?? null,
        started_at: payload.startedAt,
        seconds: payload.seconds,
        comment: payload.comment?.trim() || null,
      };
    };
    const putWorklog = (op: OutboxOp) => {
      worklogs.put(localWorklog(op));
      issueDetails.putWorklog(localIssueWorklog(op));
    };
    const removeWorklog = (id: string) => {
      worklogs.remove(id);
      issueDetails.removeWorklog(id);
    };
    const editWorklog = (id: string, fields: WorklogFields) => {
      const comment = fields.comment?.trim() || null;
      const row = worklogs.row(id);
      if (row) {
        worklogs.put({
          ...row,
          week: worklogWeek(fields.startedAt),
          started_at: fields.startedAt,
          seconds: fields.seconds,
          comment,
        });
      }
      const issueRow = issueDetails.worklogRow(id);
      if (issueRow) {
        issueDetails.putWorklog({
          ...issueRow,
          started_at: fields.startedAt,
          seconds: fields.seconds,
          comment,
        });
      }
    };
    const weekTopics = (fields: unknown) => {
      const at = (fields as { startedAt?: number } | null)?.startedAt;
      return at === undefined ? [] : [topics.worklogs(worklogWeek(at))];
    };
    // Jira has it: its row (by Jira's id) replaces the local one.
    const settleWorklog = (op: OutboxOp, dto: WorklogDto) =>
      transaction(deps.db, () => {
        if (!dto.id)
          throw new Error('Jira took the worklog but returned no id.');
        const local = localWorklog(op);
        const started = dto.started ? new Date(dto.started).getTime() : NaN;
        const startedAt = Number.isNaN(started) ? local.started_at : started;
        const seconds = dto.timeSpentSeconds ?? local.seconds;
        removeWorklog(op.target);
        worklogs.put({
          ...local,
          id: dto.id,
          started_at: startedAt,
          seconds,
          raw: JSON.stringify(dto),
        });
        issueDetails.putWorklog({
          ...localIssueWorklog(op),
          id: dto.id,
          started_at: startedAt,
          seconds,
        });
        outbox.mapId(op.target, dto.id);
        outbox.remove(op.id);
        outbox.retarget(op.issueKey, op.target, dto.id);
        this.reapplyWorklogs();
      });

    // A field's value in the local rows: the summary column, the stored
    // description or rich-text field, or the issue's raw fields.
    const setField = (key: string, field: string, value: FieldValue) => {
      if (isRichFieldId(field) && issueDetails.richFields(key)) {
        const adf =
          value && typeof value === 'object' && 'type' in value ? value : null;
        issueDetails.setRichField(key, field, {
          md: adf ? adfMarkdown(adf) : typeof value === 'string' ? value : '',
          adf,
        });
        // Kept in the raw fields too (the testing instructions field).
        if (!(field in rawFieldsOf(issues, key))) return;
      }
      if (field === 'description') {
        const adf =
          value && typeof value === 'object' && 'type' in value
            ? value
            : undefined;
        issueDetails.setDescription(
          key,
          adf ? adfMarkdown(adf) : typeof value === 'string' ? value : '',
          adf,
        );
        return;
      }
      patchRow(issues, key, (row, fields) => {
        if (field === 'summary') row.summary = String(value ?? '');
        if (field === 'reporter') {
          fields.reporter =
            value && typeof value === 'object' && 'accountId' in value
              ? {
                  accountId: value.accountId,
                  displayName: value.name,
                  avatarUrls: value.avatarUrl
                    ? { '48x48': value.avatarUrl }
                    : undefined,
                }
              : null;
          return;
        }
        if (field === 'fixVersions') {
          fields.fixVersions = (Array.isArray(value) ? value : []).flatMap(
            (item) =>
              typeof item === 'object'
                ? [{ id: item.versionId, name: item.name }]
                : [],
          );
          return;
        }
        if (field === 'parent') {
          // Only epics are offered as a parent here.
          const epic =
            value && typeof value === 'object' && 'key' in value ? value : null;
          // It moves to its new epic's page, as Jira would list it (a
          // draft's or new issue's only way there: Jira's list leaves it out,
          // and this goes back over each refresh with the create's ops). It
          // stays on the old one when no other list would keep its row.
          if (epic) issues.joinList(epicList(epic.key), key);
          if (
            row.epic_key &&
            row.epic_key !== epic?.key &&
            issues.listsHolding(key, '').length > 1
          ) {
            issues.leaveList(epicList(row.epic_key), key);
          }
          row.epic_key = epic?.key ?? null;
          row.epic_summary = epic?.summary ?? null;
          fields.parent = epic
            ? {
                key: epic.key,
                fields: {
                  summary: epic.summary,
                  issuetype: { name: 'Epic', hierarchyLevel: 1 },
                },
              }
            : null;
          return;
        }
        if (isSprintValue(value)) {
          fields[field] = withSprint(fields[field], value);
          return;
        }
        fields[field] =
          field === 'priority' && value && typeof value === 'object'
            ? { ...(fields.priority as object | undefined), ...value }
            : value;
      });
    };

    // A file added in the app, as the Attachments list shows it.
    const localAttachment = (op: OutboxOp): IssueAttachmentRow => {
      const payload = op.payload as AttachmentAddPayload;
      return {
        id: op.target,
        issue_key: op.issueKey,
        filename: payload.name,
        mime_type: payload.type,
        size: payload.size,
        author: payload.author?.name ?? null,
        created_at: op.createdAt,
      };
    };
    const settleAttachment = (op: OutboxOp, dto: AttachmentDto) => {
      const row = toAttachmentRow(op.issueKey, dto);
      if (!row) throw new Error('Jira took the file but returned no id.');
      transaction(deps.db, () => {
        issueDetails.removeAttachment(op.target);
        issueDetails.putAttachment(row);
        outbox.mapId(op.target, row.id);
        outbox.remove(op.id);
        outbox.retarget(op.issueKey, op.target, row.id);
        this.reapply([op.issueKey]);
      });
      deps.files.settle(op.target, row.id, row.mime_type.startsWith('image/'));
    };

    /**
     * Rich text that shows a file added in the app (a media node naming its
     * local id): at push time the file is in Jira (its op went first), so
     * the node takes the file's media id; failing that, a link to the file.
     */
    const resolveMedia = async <T>(client: JiraClient, doc: T): Promise<T> => {
      if (!doc || typeof doc !== 'object') return doc;
      const site = deps.siteUrl();
      const fix = async (node: AdfNode): Promise<AdfNode[]> => {
        const media = (
          node.type === 'mediaSingle' || node.type === 'mediaGroup'
            ? (node.content ?? [])
            : []
        ).find((child) => String(child.attrs?.id ?? '').startsWith('local:'));
        if (media) {
          const local = String(media.attrs?.id);
          const name = String(media.attrs?.alt ?? 'file');
          const jiraId = outbox.jiraId(local);
          const mediaId = jiraId
            ? await attachmentMediaId(client, jiraId).catch(() => null)
            : null;
          if (mediaId) {
            return [
              {
                ...node,
                content: (node.content ?? []).map((child) =>
                  child === media
                    ? {
                        ...child,
                        attrs: { ...child.attrs, id: mediaId, collection: '' },
                      }
                    : child,
                ),
              },
            ];
          }
          const href =
            jiraId && site
              ? `${site}/secure/attachment/${jiraId}/${encodeURIComponent(name)}`
              : null;
          return [
            {
              type: 'paragraph',
              content: [
                {
                  type: 'text',
                  text: name,
                  ...(href
                    ? { marks: [{ type: 'link', attrs: { href } }] }
                    : {}),
                },
              ],
            },
          ];
        }
        if (!node.content) return [node];
        const content: AdfNode[] = [];
        for (const child of node.content) content.push(...(await fix(child)));
        return [{ ...node, content }];
      };
      return (await fix(doc as unknown as AdfNode))[0] as unknown as T;
    };

    // One issue's copy of a link (by id) put in its raw `issuelinks`, or
    // taken out: Related reads it there, as Jira lists it.
    const putLink = (
      key: string,
      id: string,
      link: { type: IssueLinkType; side: LinkSide; to: RelationRef } | null,
    ) =>
      patchRow(issues, key, (_row, fields) => {
        const kept = (
          Array.isArray(fields.issuelinks) ? fields.issuelinks : []
        ).filter((entry) => (entry as { id?: unknown } | null)?.id !== id);
        if (link) {
          kept.push({
            id,
            type: link.type,
            [link.side === 'inward' ? 'inwardIssue' : 'outwardIssue']: {
              key: link.to.key,
              fields: {
                summary: link.to.summary,
                status: {
                  id: link.to.status.id,
                  name: link.to.status.name,
                  statusCategory: { key: link.to.status.category },
                },
                ...(link.to.type ? { issuetype: { name: link.to.type } } : {}),
              },
            },
          });
        }
        fields.issuelinks = kept;
      });
    // A link on both its issues (`on`), or on neither.
    const setRelation = (op: OutboxOp, id: string, on: boolean) => {
      const p = op.payload as RelationPayload | null;
      if (!p) return;
      putLink(
        op.issueKey,
        id,
        on ? { type: p.type, side: p.side, to: p.other } : null,
      );
      putLink(
        p.other.key,
        id,
        on
          ? {
              type: p.type,
              side: otherSide(p.side),
              to: relationRef(issues, op.issueKey),
            }
          : null,
      );
    };
    const linkRequest = (op: OutboxOp): LinkRequest => {
      const p = op.payload as RelationPayload;
      return {
        key: op.issueKey,
        otherKey: p.other.key,
        type: p.type,
        side: p.side,
      };
    };
    // Jira has it: the link takes Jira's id on both issues, and so do later
    // ops on it (a removal).
    const settleRelation = (op: OutboxOp, id: string) =>
      transaction(deps.db, () => {
        const other = (op.payload as RelationPayload).other.key;
        setRelation(op, op.target, false);
        outbox.mapId(op.target, id);
        outbox.remove(op.id);
        outbox.retarget(op.issueKey, op.target, id);
        outbox.retarget(other, op.target, id);
        setRelation(op, id, true);
        this.reapply([op.issueKey, other]);
      });
    // The other issue isn't in Jira yet (a draft, or a new issue still
    // waiting): the link goes with it instead, after its create, seen from
    // its side.
    const moveRelation = (op: OutboxOp) => {
      const p = op.payload as RelationPayload;
      transaction(deps.db, () => {
        outbox.remove(op.id);
        const id = outbox.add({
          issueKey: p.other.key,
          kind: 'relation.add',
          target: op.target,
          payload: {
            type: p.type,
            side: otherSide(p.side),
            other: relationRef(issues, op.issueKey),
          } satisfies RelationPayload,
          base: null,
          origin: op.origin,
          createdAt: op.createdAt,
        });
        const moved = outbox.get(id);
        if (moved) setRelation(moved, moved.target, true);
      });
      this.deps.changed([op.issueKey, p.other.key]);
      queueMicrotask(() => this.kick());
    };

    // An issue created in the app: its row, details and lists, as Jira would
    // have them, until Jira does.
    const localIssue = (op: OutboxOp) => {
      const p = op.payload as IssueCreatePayload;
      const person = (who: JiraAccount | null) =>
        who && {
          accountId: who.id,
          displayName: who.name,
          avatarUrls: who.avatarUrl ? { '48x48': who.avatarUrl } : {},
        };
      issues.putRow({
        key: op.target,
        id: op.target,
        project_key: p.projectKey,
        summary: p.summary,
        status_id: p.status.id,
        status_name: p.status.name,
        status_category: p.status.category,
        issue_type: p.type.name,
        parent_key: null,
        parent_summary: null,
        epic_key: p.epic?.key ?? null,
        epic_summary: p.epic?.summary ?? null,
        assignee_id: p.assignee?.id ?? null,
        created_at: op.createdAt,
        updated_at: op.createdAt,
        raw: JSON.stringify({
          key: op.target,
          fields: {
            summary: p.summary,
            project: { key: p.projectKey },
            issuetype: p.type,
            status: {
              id: p.status.id,
              name: p.status.name,
              statusCategory: { key: p.status.category },
            },
            assignee: person(p.assignee),
            reporter: person(p.reporter),
            ...(p.epic
              ? {
                  parent: {
                    key: p.epic.key,
                    fields: {
                      summary: p.epic.summary,
                      issuetype: { name: 'Epic', hierarchyLevel: 1 },
                    },
                  },
                }
              : {}),
          },
        }),
      });
      issueDetails.ensure(
        op.target,
        p.description ? adfMarkdown(p.description) : '',
        p.description,
        op.createdAt,
      );
      for (const [field, value] of Object.entries(p.fields ?? {})) {
        setField(op.target, field, value);
      }
      // A draft is listed in Drafts until it's published.
      if (isDraftIssueKey(op.target)) issues.joinList('drafts', op.target);
      // Where Jira would list it: My work when it's yours, its epic's page.
      if (p.assignee && p.assignee.id === deps.me()) {
        issues.joinList('assigned', op.target);
        issues.joinList('involved', op.target);
      }
      if (p.epic) issues.joinList(`epic:${p.epic.key}`, op.target);
    };
    // Jira has it: everything under the temporary key moves to Jira's.
    const settleIssue = (
      op: OutboxOp,
      created: { id: string; key: string },
    ) => {
      transaction(deps.db, () => {
        outbox.remove(op.id);
        issues.rename(op.target, created.key, created.id);
        outbox.renameIssue(op.target, created.key);
        outbox.mapId(op.target, created.key);
        this.renameRelated(op.target, created.key);
      });
      deps.renamed?.(op.target, created.key);
      this.deps.changed([created.key]);
      // Its own waiting changes now go under the real key; and Jira's view
      // of it (status, key, created) is read.
      void this.deps.refresh(created.key).catch(() => undefined);
      queueMicrotask(() => this.kick());
    };

    this.kinds = {
      'issue.create': {
        label: (op) =>
          `New issue: “${excerpt((op.payload as IssueCreatePayload).summary)}”`,
        apply: (op) => localIssue(op),
        revert: (op) => issues.forget(op.target),
        push: async (client, op) => {
          const p = op.payload as IssueCreatePayload;
          const description = p.description
            ? await resolveMedia(client, p.description)
            : null;
          settleIssue(
            op,
            await createIssue(client, {
              projectKey: p.projectKey,
              typeId: p.type.id,
              summary: p.summary,
              description,
              assigneeId: p.assignee?.id,
              epicKey: p.epic?.key,
              fields: Object.fromEntries(
                Object.entries(p.fields ?? {}).map(([field, value]) => [
                  field,
                  toJira(field, value),
                ]),
              ),
            }),
          );
        },
        adopt: async (client, op) => {
          const p = op.payload as IssueCreatePayload;
          const found = await findCreated(
            client,
            p.projectKey,
            p.summary,
            op.createdAt - CLOCK_SKEW,
          );
          if (found) settleIssue(op, { id: found.id, key: found.key });
          return !!found;
        },
      },
      'attachment.add': {
        label: (op) => `File: ${(op.payload as AttachmentAddPayload).name}`,
        apply: (op) => issueDetails.putAttachment(localAttachment(op)),
        revert: (op) => issueDetails.removeAttachment(op.target),
        push: async (client, op) => {
          const payload = op.payload as AttachmentAddPayload;
          const bytes = deps.files.read(op.target);
          if (!bytes)
            throw new Error('The file is no longer on this computer.');
          const dto = await uploadAttachment(client, op.issueKey, {
            name: payload.name,
            type: payload.type,
            bytes,
          });
          settleAttachment(op, dto);
        },
        adopt: async (client, op) => {
          const payload = op.payload as AttachmentAddPayload;
          const issue = await client.issues.getIssue({
            issueIdOrKey: op.issueKey,
            fields: ['attachment'],
          });
          const files =
            (issue.fields as { attachment?: AttachmentDto[] } | undefined)
              ?.attachment ?? [];
          const found = files.find(
            (file) =>
              file.filename === payload.name &&
              file.size === payload.size &&
              new Date(file.created ?? 0).getTime() >=
                op.createdAt - CLOCK_SKEW,
          );
          if (found) settleAttachment(op, found);
          return !!found;
        },
      },
      'attachment.delete': {
        label: (op) =>
          `File removed: ${(op.base as IssueAttachmentRow | null)?.filename ?? ''}`,
        apply: (op) => issueDetails.removeAttachment(op.target),
        revert: (op) => {
          const row = op.base as IssueAttachmentRow | null;
          if (row) issueDetails.putAttachment({ ...row, id: op.target });
        },
        push: async (client, op) => {
          try {
            await deleteAttachment(client, op.target);
          } catch (error) {
            if (!(isApiError(error) && error.status === 404)) throw error;
          }
          outbox.remove(op.id);
        },
      },
      'relation.add': {
        label: (op) => {
          const p = op.payload as RelationPayload;
          return `${relationOf(p.type, p.side)} ${p.other.key}`;
        },
        apply: (op) => setRelation(op, op.target, true),
        revert: (op) => setRelation(op, op.target, false),
        topics: (op) => {
          const other = relationOther({ kind: 'relation.add', ...op });
          return other ? [topics.issue(other)] : [];
        },
        push: async (client, op) => {
          if (isLocalIssueKey(linkRequest(op).otherKey)) {
            moveRelation(op);
            return;
          }
          settleRelation(op, await createIssueLink(client, linkRequest(op)));
        },
        adopt: async (client, op) => {
          const id = await findIssueLink(client, linkRequest(op));
          if (id) settleRelation(op, id);
          return !!id;
        },
      },
      'relation.delete': {
        label: (op) => {
          const p = op.payload as RelationPayload;
          return `Link removed: ${relationOf(p.type, p.side)} ${p.other.key}`;
        },
        apply: (op) => setRelation(op, op.target, false),
        revert: (op) => setRelation(op, op.target, true),
        topics: (op) => {
          const other = relationOther({ kind: 'relation.delete', ...op });
          return other ? [topics.issue(other)] : [];
        },
        push: async (client, op) => {
          await deleteIssueLink(client, op.target);
          outbox.remove(op.id);
        },
      },
      field: {
        label: (op) =>
          fieldLabel(
            op.target,
            op.payload as FieldValue,
            deps.fieldName?.(op.target) ?? null,
          ),
        apply: (op) =>
          setField(op.issueKey, op.target, op.payload as FieldValue),
        revert: (op) => setField(op.issueKey, op.target, op.base as FieldValue),
        // A new epic moves it between the epics' pages.
        topics: (op) =>
          op.target === 'parent'
            ? [op.payload, op.base].flatMap((value) =>
                value && typeof value === 'object' && 'key' in value
                  ? [topics.list(epicList(String(value.key)))]
                  : [],
              )
            : [],
        push: async (client, op) => {
          const mine = op.payload as FieldValue;
          const theirs = await readField(client, op.issueKey, op.target);
          if (!sameFieldValue(op.target, theirs, mine)) {
            // Someone else changed it since: never overwrite unasked.
            if (!sameFieldValue(op.target, theirs, op.base as FieldValue)) {
              throw new FieldConflict(theirs);
            }
            await editField(
              client,
              op.issueKey,
              op.target,
              op.target === 'description' || isRichFieldId(op.target)
                ? await resolveMedia(client, mine)
                : mine,
            );
          }
          outbox.remove(op.id);
        },
      },
      'comment.add': {
        label: (op) =>
          `Comment: “${excerpt((op.payload as CommentAddPayload).body)}”`,
        apply: (op) => issueDetails.putComment(localComment(op)),
        revert: (op) => issueDetails.removeComment(op.target),
        push: async (client, op) => {
          const { body, adf } = op.payload as CommentAddPayload;
          settleComment(
            op,
            await addComment(
              client,
              op.issueKey,
              adf ? await resolveMedia(client, adf) : body,
            ),
          );
        },
        adopt: async (client, op) => {
          const { body, author } = op.payload as CommentAddPayload;
          const found = (await recentComments(client, op.issueKey)).find(
            (row) =>
              row.body_md === body &&
              (!author || row.author_id === author.id) &&
              row.created_at >= op.createdAt - CLOCK_SKEW,
          );
          if (found) settleComment(op, found);
          return !!found;
        },
      },
      'comment.edit': {
        label: (op) =>
          `Comment edited: “${excerpt((op.payload as { body: string }).body)}”`,
        apply: (op) =>
          setCommentBody(
            op.target,
            op.payload as CommentEditPayload,
            op.createdAt,
          ),
        revert: (op) => {
          const base = op.base as CommentEditPayload | null;
          if (base) setCommentBody(op.target, base);
        },
        push: async (client, op) => {
          const { body, adf } = op.payload as CommentEditPayload;
          await updateComment(
            client,
            op.issueKey,
            op.target,
            adf ? await resolveMedia(client, adf) : body,
          );
          outbox.remove(op.id);
        },
      },
      transition: {
        label: (op) => {
          const from = (op.base as TransitionPayload | null)?.name;
          const to = (op.payload as TransitionPayload).name;
          return from ? `${from} → ${to}` : `Moved to ${to}`;
        },
        apply: (op) =>
          setStatus(issues, op.issueKey, op.payload as TransitionPayload),
        revert: (op) =>
          setStatus(issues, op.issueKey, op.base as TransitionPayload | null),
        push: async (client, op) => {
          // The transition read for the status it leaves: one request.
          const to = op.payload as TransitionPayload;
          const from = (op.base as TransitionPayload | null)?.id;
          const set = issueDetails.transitionSet(op.issueKey);
          const known =
            from && set?.from === from
              ? set.moves.find((move) => move.to.id === to.id)?.transitionId
              : undefined;
          await transitionTo(client, op.issueKey, to, known, {
            fields: to.fields,
            worklog: to.worklog,
          });
          outbox.remove(op.id);
          // Time logged with it is Jira's now: read the issue's worklogs.
          if (to.worklog) void deps.refresh(op.issueKey).catch(() => undefined);
        },
      },
      assign: {
        label: (op) => {
          const person = op.payload as AssignPayload;
          if (!person) return 'Unassigned';
          return person.id === deps.me()
            ? 'Assigned to you'
            : `Assigned to ${person.name}`;
        },
        apply: (op) =>
          setAssignee(issues, op.issueKey, op.payload as AssignPayload),
        revert: (op) =>
          setAssignee(issues, op.issueKey, op.base as AssignPayload),
        push: async (client, op) => {
          const person = op.payload as AssignPayload;
          await assignIssue(client, op.issueKey, person?.id ?? null);
          outbox.remove(op.id);
        },
      },
      'worklog.add': {
        label: (op) =>
          `Logged ${formatDuration((op.payload as WorklogAddPayload).seconds)}`,
        topics: (op) => weekTopics(op.payload),
        apply: (op) => putWorklog(op),
        revert: (op) => removeWorklog(op.target),
        push: async (client, op) => {
          const payload = op.payload as WorklogAddPayload;
          const dto = await addWorklog(client, op.issueKey, payload);
          settleWorklog(op, dto);
        },
        adopt: async (client, op) => {
          const payload = op.payload as WorklogAddPayload;
          const me = deps.me();
          const found = (
            await worklogsSince(client, op.issueKey, payload.startedAt - 60_000)
          ).find(
            (dto) =>
              (!me || dto.author?.accountId === me) &&
              dto.timeSpentSeconds === payload.seconds &&
              Math.abs(
                new Date(dto.started ?? 0).getTime() - payload.startedAt,
              ) < 60_000,
          );
          if (found) settleWorklog(op, found);
          return !!found;
        },
      },
      'worklog.edit': {
        label: (op) =>
          `Worklog changed to ${formatDuration((op.payload as WorklogFields).seconds)}`,
        topics: (op) => [...weekTopics(op.payload), ...weekTopics(op.base)],
        apply: (op) => editWorklog(op.target, op.payload as WorklogFields),
        revert: (op) =>
          op.base && editWorklog(op.target, op.base as WorklogFields),
        push: async (client, op) => {
          await updateWorklog(
            client,
            op.issueKey,
            op.target,
            op.payload as WorklogFields,
          );
          outbox.remove(op.id);
        },
      },
      'worklog.delete': {
        label: () => 'Worklog deleted',
        topics: (op) => {
          const row = (op.base as WorklogDeleteBase | null)?.row;
          return row ? [topics.worklogs(row.week)] : [];
        },
        apply: (op) => removeWorklog(op.target),
        revert: (op) => {
          const base = op.base as WorklogDeleteBase | null;
          if (base?.row) worklogs.put({ ...base.row, id: op.target });
          if (base?.issueRow)
            issueDetails.putWorklog({ ...base.issueRow, id: op.target });
        },
        push: async (client, op) => {
          try {
            await deleteWorklog(client, op.issueKey, op.target);
          } catch (error) {
            // Already gone is what we wanted.
            if (!(isApiError(error) && error.status === 404)) throw error;
          }
          outbox.remove(op.id);
        },
      },
      'comment.delete': {
        label: () => 'Comment deleted',
        apply: (op) => issueDetails.removeComment(op.target),
        revert: (op) => {
          const row = op.base as IssueCommentRow | null;
          if (row) issueDetails.putComment({ ...row, id: op.target });
        },
        push: async (client, op) => {
          try {
            await deleteComment(client, op.issueKey, op.target);
          } catch (error) {
            // Already gone is what we wanted.
            if (!(isApiError(error) && error.status === 404)) throw error;
          }
          outbox.remove(op.id);
        },
      },
    };

    // Every write from Jira: put pending changes back over it.
    issueDetails.onSynced((keys) => this.reapply(keys));
    issues.onSynced((keys) => {
      this.reapply(keys);
      // A list replaced from Jira leaves out the issues it doesn't have
      // yet: they go back, each with its later changes over it (the create
      // alone would put back a draft's first state, its fields lost).
      const created = this.deps.outbox
        .all()
        .filter((op) => op.kind === 'issue.create')
        .map((op) => op.issueKey);
      if (created.length > 0) this.reapply(created);
    });
    worklogs.onSynced(() => this.reapplyWorklogs());
  }

  /**
   * Applies a change locally and queues it for Jira, in one transaction.
   * Returns the op's id, or null when it cancelled a queued op instead
   * (deleting a comment Jira never saw).
   */
  enqueue(op: Omit<NewOutboxOp, 'createdAt'> & { createdAt?: number }) {
    // A link to a draft from an issue that isn't one waits with the draft.
    if (op.kind === 'relation.add') op = this.hostRelation(op);
    // Read first: one not in Jira yet is dropped below, row and all, and its
    // week still has to hear of it.
    if (op.kind === 'worklog.delete' && op.base === null) {
      op = {
        ...op,
        base: {
          row: this.deps.worklogs.row(op.target),
          issueRow: this.deps.issueDetails.worklogRow(op.target),
        } satisfies WorklogDeleteBase,
      };
    }
    const id = transaction(this.deps.db, () => {
      // Removing a link Jira doesn't have yet just drops it.
      if (op.kind === 'relation.delete') {
        const add = this.deps.outbox
          .byIssues([op.issueKey, relationOther(op) ?? op.issueKey])
          .find(
            (queued) =>
              queued.kind === 'relation.add' &&
              queued.target === op.target &&
              queued.state !== 'pushing',
          );
        if (add) {
          this.cancelOp(add);
          return null;
        }
      }
      // Removing a file Jira doesn't have yet just drops it.
      if (op.kind === 'attachment.delete') {
        const add = this.deps.outbox
          .byIssues([op.issueKey])
          .find(
            (queued) =>
              queued.kind === 'attachment.add' &&
              queued.target === op.target &&
              queued.state !== 'pushing',
          );
        if (add) {
          this.cancelOp(add);
          return null;
        }
      }
      if (op.kind === 'comment.delete' || op.kind === 'comment.edit') {
        const waiting = this.deps.outbox
          .byIssues([op.issueKey])
          .filter(
            (queued) =>
              queued.target === op.target &&
              (queued.state === 'queued' || queued.state === 'failed'),
          );
        const add = waiting.find((queued) => queued.kind === 'comment.add');
        const edit = waiting.find((queued) => queued.kind === 'comment.edit');
        // Deleting a comment Jira doesn't have yet drops it, edits and all;
        // a waiting edit is moot once it's deleted.
        if (op.kind === 'comment.delete') {
          if (add) {
            for (const queued of waiting.reverse()) this.cancelOp(queued);
            return null;
          }
          if (edit) this.cancelOp(edit);
        } else {
          const text = op.payload as CommentEditPayload;
          const body = text.body;
          // An edit of a comment not yet in Jira is its new text; a waiting
          // edit takes the newer one, and goes when back at the original.
          const merge = add ?? edit;
          if (merge) {
            if (
              merge === edit &&
              (edit.base as { body: string } | null)?.body === body
            ) {
              this.cancelOp(edit);
              return null;
            }
            this.deps.outbox.setPayload(merge.id, {
              ...(merge.payload as object),
              body,
              adf: text.adf,
            });
            this.deps.outbox.setState(merge.id, 'queued');
            const merged = this.deps.outbox.get(merge.id);
            if (merged) this.kinds[merged.kind].apply(merged);
            return this.afterFiles(merge.id);
          }
        }
      }
      // A status or assignee still waiting takes the new value instead; back
      // where Jira has it, the change is dropped.
      if (MERGED.has(op.kind)) {
        const waiting = this.deps.outbox
          .byIssues([op.issueKey])
          .find(
            (queued) =>
              queued.kind === op.kind &&
              queued.target === op.target &&
              (queued.state === 'queued' || queued.state === 'failed'),
          );
        if (waiting) {
          if (sameValue(op.kind, op.target, op.payload, waiting.base)) {
            this.cancelOp(waiting);
            return null;
          }
          this.deps.outbox.setPayload(waiting.id, op.payload);
          this.deps.outbox.setState(waiting.id, 'queued');
          const merged = this.deps.outbox.get(waiting.id);
          if (merged) this.kinds[merged.kind].apply(merged);
          return this.afterFiles(waiting.id);
        }
      }
      // A worklog Jira doesn't have yet takes an edit in its own new value,
      // and a delete drops it; a waiting edit takes a later one.
      if (op.kind === 'worklog.edit' || op.kind === 'worklog.delete') {
        const waiting = this.deps.outbox
          .byIssues([op.issueKey])
          .filter(
            (queued) =>
              queued.target === op.target &&
              (queued.state === 'queued' || queued.state === 'failed'),
          );
        const add = waiting.find((queued) => queued.kind === 'worklog.add');
        const edit = waiting.find((queued) => queued.kind === 'worklog.edit');
        if (add && op.kind === 'worklog.delete') {
          for (const queued of waiting.reverse()) this.cancelOp(queued);
          return null;
        }
        const merge = op.kind === 'worklog.edit' ? (add ?? edit) : undefined;
        if (merge) {
          const fields = op.payload as WorklogFields;
          if (
            merge === edit &&
            sameFields(fields, edit.base as WorklogFields)
          ) {
            this.cancelOp(edit);
            return null;
          }
          this.deps.outbox.setPayload(merge.id, {
            ...(merge.payload as object),
            ...fields,
          });
          this.deps.outbox.setState(merge.id, 'queued');
          const merged = this.deps.outbox.get(merge.id);
          if (merged) this.kinds[merged.kind].apply(merged);
          return merge.id;
        }
      }
      // A deleted comment's or worklog's row, for discard to put back.
      const baseOf = () => {
        const { issueDetails } = this.deps;
        if (op.base !== null) return op.base;
        if (op.kind === 'comment.delete') {
          return issueDetails.commentRow(op.target);
        }
        if (op.kind === 'attachment.delete') {
          return issueDetails.attachmentRow(op.target);
        }
        if (op.kind === 'comment.edit') {
          return commentText(issueDetails.commentRow(op.target));
        }
        return null;
      };
      const full = {
        ...op,
        base: baseOf(),
        createdAt: op.createdAt ?? this.now(),
      };
      const id = this.deps.outbox.add(full);
      const stored = this.deps.outbox.get(id);
      if (stored) this.kinds[stored.kind].apply(stored);
      return id;
    });
    this.deps.changed([op.issueKey], this.topicsOf(op));
    this.kick();
    return id;
  }

  /**
   * A text op that took a later edit (a comment not sent yet, a waiting
   * description) may now show files queued after it: it goes after them, so
   * they upload first and the text shows them. Returns its id then.
   */
  private afterFiles(id: number): number {
    const op = this.deps.outbox.get(id);
    if (!op) return id;
    const shown = localMediaIds(op.payload);
    const later = this.deps.outbox
      .byIssues([op.issueKey])
      .some(
        (file) =>
          file.kind === 'attachment.add' &&
          file.id > op.id &&
          shown.has(file.target),
      );
    if (!later) return id;
    this.deps.outbox.remove(op.id);
    return this.deps.outbox.add({
      issueKey: op.issueKey,
      kind: op.kind,
      target: op.target,
      payload: op.payload,
      base: op.base,
      origin: op.origin,
      createdAt: op.createdAt,
    });
  }

  /**
   * Drops an op Jira hasn't taken (queued or failed) and puts back what it
   * changed locally; false once it is being pushed or gone.
   */
  cancel(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op || op.state === 'pushing') return false;
    transaction(this.deps.db, () => this.cancelOp(op));
    this.deps.changed([op.issueKey], this.topicsOf(op));
    return true;
  }

  private cancelOp(op: OutboxOp) {
    this.deps.outbox.remove(op.id);
    this.kinds[op.kind].revert(op);
    this.uncertain.delete(op.id);
    const other = relationOther(op);
    this.reapply(other ? [op.issueKey, other] : [op.issueKey]);
  }

  /**
   * A new link from an issue that isn't a draft to one that is: it's kept
   * under the draft, seen from its side, so it waits for Publish with it.
   */
  private hostRelation<T extends Pick<OutboxOp, 'issueKey' | 'payload'>>(
    op: T,
  ): T {
    const p = op.payload as RelationPayload;
    if (isDraftIssueKey(op.issueKey) || !isDraftIssueKey(p.other.key))
      return op;
    return {
      ...op,
      issueKey: p.other.key,
      payload: {
        type: p.type,
        side: otherSide(p.side),
        other: relationRef(this.deps.issues, op.issueKey),
      } satisfies RelationPayload,
    };
  }

  /**
   * An issue got a new key (published, or created in Jira): links to it
   * from other issues' waiting ops name the new one.
   */
  private renameRelated(from: string, to: string) {
    const touched: string[] = [];
    for (const op of this.deps.outbox.all()) {
      if (relationOther(op) !== from) continue;
      const p = op.payload as RelationPayload;
      this.deps.outbox.setPayload(op.id, {
        ...p,
        other: { ...p.other, key: to },
      });
      touched.push(op.issueKey);
    }
    if (touched.length > 0) this.reapply([...touched, to]);
  }

  /** Jira's id for a row the app made, once pushed. */
  jiraId(localId: string) {
    return this.deps.outbox.jiraId(localId);
  }

  /** The op that made or last changed a target, if it is still waiting. */
  pendingFor(issueKey: string, target: string) {
    return this.deps.outbox
      .byIssues([issueKey])
      .filter((op) => op.target === target)
      .at(-1);
  }

  /**
   * Puts pending ops back over the local rows of these issues (all when none
   * given), in push order. Runs inside the sync write's transaction.
   */
  reapply(keys?: string[]) {
    if (!keys) {
      for (const op of this.deps.outbox.all()) this.kinds[op.kind].apply(op);
      return;
    }
    // And links to them waiting under other issues: each issue keeps a copy.
    const ops = this.deps.outbox
      .all()
      .filter(
        (op) =>
          keys.includes(op.issueKey) ||
          keys.includes(relationOther(op) ?? op.issueKey),
      );
    for (const op of ops) this.kinds[op.kind].apply(op);
  }

  /** Puts pending worklog changes back over the worklogs Jira sent. */
  private reapplyWorklogs() {
    for (const op of this.deps.outbox.all()) {
      if (op.kind.startsWith('worklog.')) this.kinds[op.kind].apply(op);
    }
  }

  /** The topics besides their issues' that these ops touch. */
  private topicsOf(
    ...ops: Pick<OutboxOp, 'kind' | 'target' | 'payload' | 'base'>[]
  ) {
    return ops.flatMap((op) => this.kinds[op.kind].topics?.(op) ?? []);
  }

  /** Discards a change: Jira never gets it, and the issue is read again. */
  discard(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op) return;
    if (op.state === 'pushing') {
      throw new Error('It’s being sent to Jira right now; try again shortly.');
    }
    // Later ops on what this one made (an edit of a comment never added)
    // can't be pushed without it.
    const dependent = this.deps.outbox
      .byIssues([op.issueKey])
      .filter(
        (later) =>
          later.id > op.id &&
          later.target === op.target &&
          op.kind.endsWith('.add'),
      );
    transaction(this.deps.db, () => {
      for (const later of dependent.reverse()) this.cancelOp(later);
      this.cancelOp(op);
    });
    this.deps.changed([op.issueKey], this.topicsOf(op, ...dependent));
    if (this.deps.online()) void this.deps.refresh(op.issueKey).catch(() => {});
  }

  /** Tries a failed change again now. */
  retry(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op || op.state === 'pushing') return;
    this.deps.outbox.setState(id, 'queued');
    this.deps.changed([op.issueKey], this.topicsOf(op));
    this.kick();
  }

  /** Pushes an op in conflict over Jira's value. */
  keepMine(id: number) {
    const op = this.deps.outbox.get(id);
    if (!op || op.state !== 'conflict') return;
    this.deps.outbox.keepMine(id);
    this.deps.changed([op.issueKey], this.topicsOf(op));
    this.kick();
  }

  /** Tries every waiting or failed change again now. */
  retryAll() {
    const keys = new Set<string>();
    const touched: OutboxOp[] = [];
    for (const op of this.deps.outbox.all()) {
      if (op.state === 'pushing') continue;
      this.deps.outbox.setState(op.id, 'queued');
      keys.add(op.issueKey);
      touched.push(op);
    }
    this.paused = false;
    if (keys.size) this.deps.changed([...keys], this.topicsOf(...touched));
    this.kick();
  }

  /** Stops pushing until `resume` (Jira refused the credentials). */
  pause() {
    this.paused = true;
  }

  resume() {
    this.paused = false;
    this.kick();
  }

  /** What every window shows: each waiting change and whether pushing waits. */
  status(): OutboxStatus {
    // A draft's changes aren't waiting for Jira: they wait for Publish.
    const entries: OutboxEntry[] = this.waiting().map((op) => ({
      id: op.id,
      issueKey: op.issueKey,
      kind: op.kind,
      target: op.target,
      label: this.kinds[op.kind].label(op),
      state: op.state,
      error: op.error ?? undefined,
      copyText: copyTextOf(op),
      createdAt: op.createdAt,
    }));
    return { entries, paused: this.paused };
  }

  /** Markers for the rows of one issue the waiting changes touch, by target id. */
  markers(issueKey: string): Map<string, SyncMarkers> {
    const markers = new Map<string, SyncMarkers>();
    if (isDraftIssueKey(issueKey)) return markers;
    for (const op of this.deps.outbox.byIssues([issueKey])) {
      const failed = op.state === 'failed' || op.state === 'conflict';
      const marker = markers.get(op.target) ?? {};
      if (failed) marker.syncError ??= op.error ?? 'Jira refused this change.';
      else marker.pending = true;
      markers.set(op.target, marker);
    }
    return markers;
  }

  /** Markers of every worklog with a change waiting, by its id. */
  worklogMarkers(): Map<string, SyncMarkers> {
    const markers = new Map<string, SyncMarkers>();
    for (const op of this.waiting()) {
      if (!op.kind.startsWith('worklog.')) continue;
      const marker = markers.get(op.target) ?? {};
      if (op.state === 'failed' || op.state === 'conflict')
        marker.syncError ??= op.error ?? 'Jira refused this change.';
      else marker.pending = true;
      markers.set(op.target, marker);
    }
    return markers;
  }

  /** Status and assignee markers of every issue with such a change waiting. */
  issuePending(): Map<string, NonNullable<Issue['pending']>> {
    const pending = new Map<string, NonNullable<Issue['pending']>>();
    for (const op of this.waiting()) {
      if (op.kind !== 'transition' && op.kind !== 'assign') continue;
      const field = op.kind === 'transition' ? 'status' : 'assignee';
      const failed = op.state === 'failed' || op.state === 'conflict';
      const entry = pending.get(op.issueKey) ?? {};
      entry[field] = failed
        ? { syncError: op.error ?? 'Jira refused this change.' }
        : { pending: true };
      pending.set(op.issueKey, entry);
    }
    return pending;
  }

  /** Every op waiting for Jira: all but drafts'. */
  private waiting() {
    return this.deps.outbox.all().filter((op) => !isDraftIssueKey(op.issueKey));
  }

  /**
   * Publishes drafts: each goes to Jira as a new issue (renamed to its
   * `NEW-` key, so tabs and pages follow it), its field and assignee edits
   * folded into the create, so Jira gets them on creation (its required
   * fields too, and one "created" for watchers instead of edits after);
   * rich text, comments, files and status moves go after, in order.
   * Returns the new keys.
   */
  publishDrafts(keys: string[]): string[] {
    const { db, issues, outbox } = this.deps;
    const published: [string, string][] = [];
    transaction(db, () => {
      for (const key of keys) {
        if (!isDraftIssueKey(key)) continue;
        const ops = outbox.byIssues([key]);
        const create = ops.find((op) => op.kind === 'issue.create');
        if (!create) continue;
        const payload = { ...(create.payload as IssueCreatePayload) };
        const fields = { ...payload.fields };
        for (const op of ops) {
          if (op.kind === 'assign') {
            payload.assignee = op.payload as AssignPayload;
          } else if (op.kind === 'field' && foldsIntoCreate(op.target)) {
            const value = op.payload as FieldValue;
            if (op.target === 'summary') payload.summary = String(value ?? '');
            else if (op.target === 'parent') {
              payload.epic =
                value && typeof value === 'object' && 'key' in value
                  ? {
                      key: String(value.key),
                      summary: String(
                        (value as { summary?: unknown }).summary ?? value.key,
                      ),
                    }
                  : null;
            } else fields[op.target] = value;
          } else continue;
          outbox.remove(op.id);
        }
        outbox.setPayload(create.id, { ...payload, fields });
        const to = newIssueKey();
        issues.rename(key, to, to);
        outbox.renameIssue(key, to);
        this.renameRelated(key, to);
        issues.leaveList('drafts', to);
        this.reapply([to]);
        published.push([key, to]);
      }
    });
    for (const [from, to] of published) this.deps.renamed?.(from, to);
    if (published.length) {
      this.deps.changed(published.flatMap(([from, to]) => [from, to]));
      this.kick();
    }
    return published.map(([, to]) => to);
  }

  /**
   * Discards drafts: every change under them and the issue itself. Returns
   * the ops as they were, for `restoreDrafts` (undo).
   */
  discardDrafts(keys: string[]): NewOutboxOp[] {
    const drafts = keys.filter(isDraftIssueKey);
    // Theirs, and links to them waiting under other issues.
    const ops = this.deps.outbox
      .all()
      .filter(
        (op) =>
          drafts.includes(op.issueKey) ||
          drafts.includes(relationOther(op) ?? ''),
      );
    transaction(this.deps.db, () => {
      for (const op of [...ops].reverse()) this.cancelOp(op);
      for (const key of drafts) {
        this.deps.issues.leaveList('drafts', key);
        this.deps.issues.forget(key);
      }
    });
    this.deps.changed(
      [...new Set([...drafts, ...ops.map((op) => op.issueKey)])],
      this.topicsOf(...ops),
    );
    this.deps.discarded?.(drafts);
    return ops.map((op) => ({
      issueKey: op.issueKey,
      kind: op.kind,
      target: op.target,
      payload: op.payload,
      base: op.base,
      origin: op.origin,
      createdAt: op.createdAt,
    }));
  }

  /** Puts discarded drafts back, their changes in their order. */
  restoreDrafts(ops: NewOutboxOp[]) {
    const keys = [...new Set(ops.map((op) => op.issueKey))];
    transaction(this.deps.db, () => {
      for (const op of ops) this.deps.outbox.add(op);
      this.reapply(keys);
    });
    this.deps.changed(keys, this.topicsOf(...ops));
  }

  /** The local ids of every file waiting to upload, drafts' included. */
  fileTargets() {
    return this.deps.outbox
      .all()
      .filter((op) => op.kind === 'attachment.add')
      .map((op) => op.target);
  }

  /** Issues with waiting changes: kept stored whatever the lists let go. */
  issueKeys() {
    return this.deps.outbox.issueKeys();
  }

  /**
   * Pushes due ops soon (after a change, on reconnect, on focus). `now`:
   * also those backing off, since the connection may be back (focus, online).
   */
  kick({ now = false }: { now?: boolean } = {}) {
    if (now) this.urgent = true;
    if (this.draining) {
      this.again = true;
      return;
    }
    const urgent = this.urgent;
    this.urgent = false;
    this.draining = this.drain(urgent)
      .then((ran) => {
        // Offline, signed out or paused: online, focus or sign-in kick it.
        if (ran) this.schedule();
      })
      .finally(() => {
        this.draining = null;
        if (this.again) {
          this.again = false;
          this.kick();
        }
      });
  }

  /** Wakes again when the next backed-off op is due. */
  private schedule() {
    clearTimeout(this.timer);
    const now = this.now();
    const next = this.deps.outbox
      .all()
      .filter((op) => op.state === 'queued' && op.nextAt > now)
      .reduce((soonest, op) => Math.min(soonest, op.nextAt), Infinity);
    if (!Number.isFinite(next)) return;
    this.timer = setTimeout(
      () => this.kick(),
      Math.max(1_000, next - this.now()),
    );
  }

  /** Pushes what is due; false when it couldn't try (offline, signed out, paused). */
  private async drain(urgent: boolean) {
    const client = this.deps.client();
    if (!client || this.paused || !this.deps.online()) return false;
    const now = this.now();
    const byIssue = new Map<string, OutboxOp[]>();
    for (const op of this.deps.outbox.all()) {
      // A draft waits for Publish.
      if (isDraftIssueKey(op.issueKey)) continue;
      byIssue.set(op.issueKey, [...(byIssue.get(op.issueKey) ?? []), op]);
    }
    // An issue's ops go in order: one that failed holds the rest back.
    const due = [...byIssue].filter(([, ops]) => {
      const first = ops[0];
      return first.state === 'queued' && (urgent || first.nextAt <= now);
    });
    await mapLimit(due, CONCURRENCY, ([key]) =>
      this.pushIssue(client, key, urgent),
    );
    return true;
  }

  private async pushIssue(client: JiraClient, key: string, urgent: boolean) {
    let pushed = false;
    for (;;) {
      if (this.paused || this.deps.client() !== client) break;
      // Read each time: undo may have cancelled one, or added one.
      const op = this.deps.outbox.byIssues([key])[0];
      if (!op || op.state !== 'queued') break;
      if (!urgent && op.nextAt > this.now()) break;
      this.deps.outbox.setState(op.id, 'pushing', { attempt: true });
      const touched = this.topicsOf(op);
      this.deps.changed([key], touched);
      const kind = this.kinds[op.kind];
      try {
        const adopted =
          this.uncertain.has(op.id) && kind.adopt
            ? await kind.adopt(client, op)
            : false;
        if (!adopted) await kind.push(client, op);
        this.uncertain.delete(op.id);
        pushed = true;
        this.deps.changed([key], touched);
      } catch (error) {
        this.failed(op, error);
        this.deps.changed([key], touched);
        break;
      }
    }
    if (!pushed || !this.deps.online()) return;
    // Jira derives more than it answered (`updated`, the thread's order):
    // read the issue again, after any read that began before the push.
    await this.deps.settled(key);
    await this.deps.refresh(key).catch(() => undefined);
  }

  /** Sorts a failed attempt: try later, wait for sign-in, or ask the user. */
  private failed(op: OutboxOp, error: unknown) {
    if (error instanceof FieldConflict) {
      this.deps.outbox.setConflict(op.id, error.theirs, error.message);
      return;
    }
    const later = (uncertain: boolean, wait?: number) => {
      if (uncertain) this.uncertain.add(op.id);
      const backoff = Math.min(
        BACKOFF_MAX,
        BACKOFF_FIRST * 2 ** Math.max(0, op.attempts),
      );
      this.deps.outbox.setState(op.id, 'queued', {
        nextAt: this.now() + Math.max(wait ?? 0, backoff),
        error: jiraMessage(error),
      });
    };
    // The request may have reached Jira before the connection dropped.
    if (this.deps.isOfflineError(error)) return later(true);
    if (isRateLimitError(error)) return later(false, error.retryAfterMs);
    if (isApiError(error)) {
      if (error.status === 401) {
        this.paused = true;
        this.deps.outbox.setState(op.id, 'queued');
        return;
      }
      if (error.status >= 500) return later(true);
    }
    this.deps.outbox.setState(op.id, 'failed', { error: jiraMessage(error) });
    // A move the workflow won't make can't succeed later: it's undone, and
    // said why, instead of waiting in Not saved for a retry that can't work.
    if (op.kind === 'transition' && error instanceof TransitionRefused) {
      this.discard(op.id);
      this.deps.moveRefused?.(op, error.message, error.reason);
    }
  }
}
