// Issue mutations that change local state only. `issueMarkSeen` records when
// the user last opened an issue in the app; it's never undoable and no other
// window shows it (topics `[]`). Links
// added in the app are local only too: undo removes or puts back the row.
// Comments go to Jira through the outbox: undo cancels the queued op, or
// deletes the comment once Jira has it. A status or assignee change is undone
// by queueing the value it replaced, which merges into the op while it waits
// and follows it to Jira once pushed.

import { isRichFieldId } from '../../shared/rich-fields';
import { randomUUID } from 'node:crypto';
import type { MutationName, MutationParams } from '../../shared/data/mutations';
import type { IssueStatus } from '../../shared/data/models';
import type { JiraAccount } from '../../shared/jira-connection';
import type { EditableField } from '../../shared/data/mutations';
import type {
  IssueAttachmentRow,
  IssueDetailsRepository,
} from '../db/issue-details';
import type { IssueLinkRepository, LocalLinkRow } from '../db/issue-links';
import {
  fromJira,
  sameFieldValue,
  type FieldValue,
  type PriorityRef,
} from '../jira/issue-edits';
import type { IssueRepository } from '../db/issues';
import { adfMarkdown } from '../../shared/adf';
import { markdownAdf } from '../../shared/markdown-adf';
import type { AdfDoc } from '../../shared/rich-text';
import { isLocalAttachment } from '../../shared/attachments';
import { isDraftIssueKey, isLocalIssueKey } from '../../shared/new-issue';
import type { HeldFile, PendingFileStore } from '../sync/pending-files';
import type { SprintRef } from '../jira/sprints';
import type { VersionRef } from '../jira/issue-edits';
import {
  relationRef,
  type IssueCreatePayload,
  type RelationPayload,
  type AttachmentAddPayload,
  type AssignPayload,
  type CommentAddPayload,
  type CommentEditPayload,
  type Outbox,
  type TransitionPayload,
} from '../sync/outbox';
import type { IssueLinkType, LinkSide } from '../../shared/data/models';
import {
  DEFAULT_LINK_TYPES,
  isSymmetric,
  relationOf,
} from '../../shared/issue-relations';
import { urlTitle, webUrl } from './links';
import type { MutationImpl } from './mutations';
import { revertOutboxWrite } from './undo';

export type IssueMutations = {
  [M in Extract<MutationName, `issue${string}`>]: MutationImpl<
    MutationParams<M>
  >;
};

/** A stored ADF document (JSON), or undefined. */
const parseAdf = (json: string | null | undefined): AdfDoc | undefined => {
  try {
    return json ? (JSON.parse(json) as AdfDoc) : undefined;
  } catch {
    return undefined;
  }
};

/** A held file a save attached, and its op (null once it merged away). */
interface AttachedFile {
  issueKey: string;
  target: string;
  file: HeldFile;
  op: number | null;
}

/** The largest file attached from the app. */
const MAX_UPLOAD_BYTES = 100 * 1024 * 1024;

/** Longest title kept for a link the user added. */
const LINK_TITLE_MAX = 200;

export function createIssueMutations(deps: {
  issues: IssueRepository;
  issueLinks: IssueLinkRepository;
  outbox: Outbox;
  /** The signed-in user, the author of what they write. */
  me: () => JiraAccount | null;
  /** Someone the app has seen, by account id (an assignee's name before Jira answers). */
  person: (id: string) => JiraAccount | null;
  /** A status the issue can be in, by id (its transitions, its project's). */
  statusOf: (key: string, statusId: string) => IssueStatus | null;
  /** A project's first status (its first To do), for an issue just created. */
  firstStatus: (projectKey: string) => IssueStatus;
  /** The site's priorities (the priority field's choices). */
  priorities: () => PriorityRef[];
  /** The site's issue link types, as last read. */
  linkTypes: () => IssueLinkType[];
  /** The story points field the issue uses, once the site's are known. */
  pointsField: (key: string) => string | null;
  /** The site's sprint field, once known. */
  sprintField: () => string | null;
  /** A project's open sprints (the sprint field's choices). */
  sprints: (projectKey: string) => SprintRef[];
  /** The site's "Start date" field, once known. */
  startDateField: () => string | null;
  /** A project's versions the app knows (fix versions' names). */
  versions: (projectKey: string) => VersionRef[];
  issueDetails: Pick<
    IssueDetailsRepository,
    'details' | 'commentRow' | 'richFields' | 'attachmentRow'
  >;
  /** Files added in the app, kept on disk until uploaded. */
  files: Pick<PendingFileStore, 'save' | 'hold' | 'take' | 'release'>;
  now?: () => number;
  newId?: () => string;
}): IssueMutations {
  const now = deps.now ?? Date.now;
  const newId = deps.newId ?? randomUUID;

  // The row a new link becomes, made once so redo puts back the same id.
  const newLink = ({
    key,
    url: typed,
    title,
  }: MutationParams<'issueLinkAdd'>): LocalLinkRow => {
    const url = webUrl(typed);
    if (!url) throw new Error('A link must be an http or https address.');
    return {
      id: newId(),
      issue_key: key.trim().toUpperCase(),
      url: url.href,
      title: (title?.trim() || urlTitle(url)).slice(0, LINK_TITLE_MAX),
      created_at: now(),
    };
  };
  /** The stored link `id` names on `key`: `local:<uuid>` as listed, or bare. */
  const linkOf = ({ key, id }: MutationParams<'issueLinkRemove'>) => {
    const row = deps.issueLinks.get(id.replace(/^local:/, ''));
    return row && row.issue_key === key.trim().toUpperCase() ? row : null;
  };
  // A comment as Jira will store it: the text read back through ADF, so the
  // local row reads like the one Jira returns (and the outbox can find it).
  /**
   * Rich text as the outbox carries it: Jira's ADF (Markdown converted),
   * and the Markdown the local rows show. Null when it says nothing.
   */
  const richText = (body: string | AdfDoc) => {
    const adf = typeof body === 'string' ? markdownAdf(body.trim()) : body;
    const markdown = adfMarkdown(adf);
    return markdown || adf.content.some((node) => node.type !== 'paragraph')
      ? { body: markdown, adf }
      : null;
  };
  /**
   * Attaches the held files a text being saved shows (pasted while it was
   * written), each before the text, so it uploads first; files pasted and
   * taken out again before saving never are. `into` collects them, for
   * undo to take back with the text.
   */
  const attachHeld = (
    issueKey: string,
    doc: unknown,
    into?: AttachedFile[],
  ) => {
    const ids = new Set<string>();
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      const { type, attrs, content } = node as {
        type?: unknown;
        attrs?: { id?: unknown };
        content?: unknown;
      };
      if (type === 'media' && typeof attrs?.id === 'string') ids.add(attrs.id);
      if (Array.isArray(content)) content.forEach(walk);
    };
    walk(doc);
    for (const id of ids) {
      const file = isLocalAttachment(id) ? deps.files.take(id) : null;
      if (!file) continue;
      const op = queueAttachment({
        issueKey,
        target: id,
        payload: {
          name: file.name,
          type: file.type,
          size: file.size,
          author: deps.me(),
        },
      });
      into?.push({ issueKey, target: id, file, op });
    }
  };
  /**
   * Undoing a save takes back the files it attached: one Jira hasn't taken
   * is held again (redo attaches it anew), one it has is removed there.
   */
  const detachFiles = (files: AttachedFile[]) => {
    for (const { issueKey, target, file, op } of files.splice(0).reverse()) {
      if (op !== null && deps.outbox.cancel(op)) {
        deps.files.release(target, file);
        continue;
      }
      deps.outbox.enqueue({
        issueKey,
        kind: 'attachment.delete',
        target: deps.outbox.jiraId(target) ?? target,
        payload: null,
        base: null,
        origin: 'app',
      });
    }
  };
  const newComment = ({ key, body }: MutationParams<'issueCommentAdd'>) => {
    const text = richText(body);
    if (!text) throw new Error('A comment needs some text.');
    const payload: CommentAddPayload = { ...text, author: deps.me() };
    return {
      issueKey: key.trim().toUpperCase(),
      target: `local:${newId()}`,
      payload,
    };
  };
  const queueComment = (
    comment: ReturnType<typeof newComment>,
    files?: AttachedFile[],
  ) => {
    attachHeld(comment.issueKey, comment.payload.adf, files);
    return deps.outbox.enqueue({
      ...comment,
      kind: 'comment.add',
      base: null,
      origin: 'app',
    });
  };

  // The issue's status and assignee as stored now, for undo to put back.
  const currentStatus = (key: string): TransitionPayload | null => {
    const row = deps.issues.row(key);
    return row
      ? {
          id: row.status_id,
          name: row.status_name,
          category: row.status_category,
        }
      : null;
  };
  const currentAssignee = (key: string): AssignPayload => {
    const found = deps.issues.withRaw(key);
    const fields = (found?.raw as { fields?: { assignee?: unknown } } | null)
      ?.fields;
    const person = fields?.assignee as
      | {
          accountId?: string;
          displayName?: string;
          avatarUrls?: Record<string, string>;
        }
      | null
      | undefined;
    return person?.accountId
      ? {
          id: person.accountId,
          name: person.displayName ?? person.accountId,
          avatarUrl: person.avatarUrls?.['48x48'],
        }
      : null;
  };
  const queueStatus = (key: string, status: TransitionPayload) =>
    deps.outbox.enqueue({
      issueKey: key,
      kind: 'transition',
      target: 'status',
      payload: status,
      base: currentStatus(key),
      origin: 'app',
    });
  const queueAssignee = (key: string, person: AssignPayload) =>
    deps.outbox.enqueue({
      issueKey: key,
      kind: 'assign',
      target: 'assignee',
      payload: person,
      base: currentAssignee(key),
      origin: 'app',
    });
  // The move's target, with what its screen asked for (sent with it).
  const transition = ({
    key,
    statusId,
    fields,
    worklog,
  }: MutationParams<'issueTransition'>) => {
    const issueKey = key.trim().toUpperCase();
    if (!deps.issues.row(issueKey))
      throw new Error(`${issueKey} isn’t stored.`);
    const known = deps.statusOf(issueKey, statusId);
    if (!known) throw new Error('That status isn’t known for this issue.');
    const status: TransitionPayload = {
      ...known,
      ...(fields?.length ? { fields } : {}),
      ...(worklog?.seconds ? { worklog } : {}),
    };
    return { issueKey, status };
  };
  // Who it goes to, named from the start: you, who the caller picked, who
  // the app has seen, else just the id (Jira's answer names them).
  const assignee = ({
    key,
    accountId,
    person: picked,
  }: MutationParams<'issueAssign'>) => {
    const issueKey = key.trim().toUpperCase();
    if (!deps.issues.row(issueKey))
      throw new Error(`${issueKey} isn’t stored.`);
    const me = deps.me();
    const who = (): AssignPayload => {
      if (accountId === null) return null;
      if (me?.id === accountId) return me;
      if (picked) return { id: accountId, ...picked };
      return deps.person(accountId) ?? { id: accountId, name: accountId };
    };
    return { issueKey, person: who() };
  };

  // A field's Jira id (story points: the site's field) and its value now,
  // as stored, in the app's shape.
  const fieldId = (key: string, field: EditableField) => {
    if (field === 'epic') return 'parent';
    if (field === 'sprint') {
      const id = deps.sprintField();
      if (!id)
        throw new Error('The sprint field isn’t known for this site yet.');
      return id;
    }
    if (field === 'startDate') {
      const id = deps.startDateField();
      if (!id) throw new Error('This site has no Start date field.');
      return id;
    }
    if (field !== 'points') return field;
    const id = deps.pointsField(key);
    if (!id) throw new Error('Story points aren’t known for this site yet.');
    return id;
  };
  const currentField = (key: string, id: string): FieldValue => {
    // A rich-text field as kept with the details (Jira's ADF, else its
    // Markdown); a custom field not kept there is in the raw fields.
    if (isRichFieldId(id)) {
      const value = deps.issueDetails.richFields(key)?.values[id];
      if (value) {
        if (!value.md.trim()) return null;
        return (value.adf as AdfDoc | null) ?? markdownAdf(value.md);
      }
    }
    if (id === 'description') {
      const details = deps.issueDetails.details(key);
      if (!details) return null;
      return (
        (details.adf as AdfDoc | undefined) ??
        (details.description ? markdownAdf(details.description) : null)
      );
    }
    const raw = deps.issues.withRaw(key)?.raw as
      | { fields?: Record<string, unknown> }
      | undefined;
    return fromJira(id, raw?.fields?.[id]);
  };
  /** The typed value checked and shaped as the field keeps it. */
  const fieldValue = (
    key: string,
    field: EditableField,
    value: MutationParams<'issueSetField'>['value'],
  ): FieldValue => {
    switch (field) {
      case 'sprint': {
        if (value === null || value === '') return { sprintId: null, name: '' };
        const project = deps.issues.byKeys([key]).get(key)?.projectKey ?? '';
        const found = deps
          .sprints(project)
          .find((sprint) => sprint.sprintId === Number(value));
        if (!found) throw new Error('That sprint isn’t open in this project.');
        return found;
      }
      case 'summary': {
        const text = String(value ?? '')
          .replace(/\s+/g, ' ')
          .trim();
        if (!text) throw new Error('A title can’t be empty.');
        return text.slice(0, 255);
      }
      case 'description': {
        if (value === null) return null;
        const text =
          typeof value === 'object' && !Array.isArray(value) && 'type' in value
            ? richText(value)
            : richText(String(value));
        return text?.adf ?? null;
      }
      case 'labels': {
        // Jira's labels have no spaces: commas and spaces both separate.
        const list = (
          Array.isArray(value) ? value : String(value ?? '').split(/[\s,]+/)
        )
          .map((label) => label.trim())
          .filter(Boolean);
        return [...new Set(list)];
      }
      case 'duedate':
      case 'startDate': {
        if (value === null || value === '') return null;
        if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value))
          throw new Error('A date is a day: YYYY-MM-DD.');
        return value;
      }
      case 'reporter': {
        if (value === null || value === '') return null;
        if (typeof value === 'object' && 'id' in value && 'name' in value)
          return {
            accountId: value.id,
            name: value.name,
            avatarUrl: value.avatarUrl,
          };
        const id = String(value).trim();
        const me = deps.me();
        const known = me?.id === id ? me : deps.person(id);
        return {
          accountId: id,
          name: known?.name ?? id,
          avatarUrl: known?.avatarUrl,
        };
      }
      case 'fixVersions': {
        if (value === null || value === '') return [];
        const project = deps.issues.byKeys([key]).get(key)?.projectKey ?? '';
        const known = deps.versions(project);
        const ids = Array.isArray(value) ? value : [String(value)];
        return [...new Set(ids)].map((id) => ({
          versionId: id,
          name: known.find((v) => v.versionId === id)?.name ?? id,
        }));
      }
      case 'priority': {
        if (value === null || value === '') return null;
        const found = deps.priorities().find((p) => p.id === String(value));
        if (!found) throw new Error('That priority isn’t known for this site.');
        return found;
      }
      case 'epic': {
        if (value === null || value === '') return null;
        const key = String(value).trim().toUpperCase();
        const epic = deps.issues.byKeys([key]).get(key);
        return { key, summary: epic?.summary ?? key };
      }
      case 'points': {
        if (value === null || value === '') return null;
        const points = Number(value);
        if (!Number.isFinite(points) || points < 0)
          throw new Error('Story points are a number, 0 or more.');
        return points;
      }
    }
  };
  const queueField = (
    key: string,
    id: string,
    value: FieldValue,
    files?: AttachedFile[],
  ) => {
    // Rich text (the description, Testing instructions): its pasted files.
    attachHeld(key, value, files);
    return deps.outbox.enqueue({
      issueKey: key,
      kind: 'field',
      target: id,
      payload: value,
      base: currentField(key, id),
      origin: 'app',
    });
  };
  const FIELD_NAMES: Record<EditableField, string> = {
    summary: 'title',
    description: 'description',
    labels: 'labels',
    duedate: 'due date',
    priority: 'priority',
    points: 'story points',
    epic: 'epic',
    sprint: 'sprint',
    startDate: 'start date',
    reporter: 'reporter',
    fixVersions: 'fix versions',
  };
  const fieldEdit = (params: MutationParams<'issueSetField'>) => {
    const key = params.key.trim().toUpperCase();
    const issue = deps.issues.byKeys([key]).get(key);
    if (!issue) throw new Error(`${key} isn’t stored.`);
    // Rich-text custom fields (shared/rich-fields.ts): queued like the
    // description, for a field the issue has (its edit screen, else a value
    // read from Jira).
    if (isRichFieldId(params.field)) {
      const id = params.field;
      const stored = deps.issueDetails.richFields(key);
      const name =
        stored?.screen?.find((field) => field.id === id)?.name ??
        (stored && id in stored.values ? id : null);
      if (!name) throw new Error(`${key} has no rich-text field ${id}.`);
      const { value } = params;
      const isDoc =
        !!value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        'type' in value;
      if (value !== null && typeof value !== 'string' && !isDoc)
        throw new Error(`${name} takes rich text or Markdown.`);
      const text = value === null ? null : richText(value as string | AdfDoc);
      return { key, id, value: text?.adf ?? null, name };
    }
    if (params.field === 'epic' && (issue.parent || issue.type === 'Epic')) {
      throw new Error(`${key} can’t be put in an epic.`);
    }
    if (params.field === 'sprint' && (issue.parent || issue.type === 'Epic')) {
      // A subtask goes with its parent; an epic isn't planned in sprints.
      throw new Error(`${key} can’t be put in a sprint.`);
    }
    return {
      key,
      id: fieldId(key, params.field),
      value: fieldValue(key, params.field, params.value),
      name: FIELD_NAMES[params.field],
    };
  };

  // A stored comment, and its text as Jira will keep it.
  const storedComment = (key: string, id: string) => {
    const row = deps.issueDetails.commentRow(id);
    if (!row || row.issue_key !== key.trim().toUpperCase())
      throw new Error('That comment isn’t stored.');
    return row;
  };
  const commentText = (body: string | AdfDoc) => {
    const text = richText(body);
    if (!text) throw new Error('A comment needs some text.');
    return text;
  };
  const queueCommentEdit = (
    issueKey: string,
    id: string,
    text: CommentEditPayload,
    files?: AttachedFile[],
  ) => {
    attachHeld(issueKey, text.adf, files);
    return deps.outbox.enqueue({
      issueKey,
      kind: 'comment.edit',
      target: id,
      payload: text,
      base: null,
      origin: 'app',
    });
  };
  const queueCommentDelete = (issueKey: string, id: string) =>
    deps.outbox.enqueue({
      issueKey,
      kind: 'comment.delete',
      target: id,
      payload: null,
      base: null,
      origin: 'app',
    });

  // A file added in the app: on disk under its local id, then queued.
  const newAttachment = (params: MutationParams<'issueAttachmentAdd'>) => {
    if (!isLocalAttachment(params.id)) throw new Error('Not a local file id.');
    if (params.data.byteLength === 0) throw new Error('The file is empty.');
    if (params.data.byteLength > MAX_UPLOAD_BYTES)
      throw new Error('Files up to 100 MB can be attached here.');
    const name = params.name.trim().replace(/[\\/]/g, '_') || 'file';
    const payload: AttachmentAddPayload = {
      name,
      type: params.type || 'application/octet-stream',
      size: params.data.byteLength,
      author: deps.me(),
    };
    return {
      issueKey: params.key.trim().toUpperCase(),
      target: params.id,
      payload,
    };
  };
  /** A file on the issue as listed (Jira's, or one not uploaded yet). */
  const storedFile = ({ key, id }: MutationParams<'issueAttachmentRemove'>) => {
    const row = deps.issueDetails.attachmentRow(id);
    if (!row || row.issue_key !== key.trim().toUpperCase())
      throw new Error(`No such file on ${key}.`);
    return row;
  };
  /**
   * Removes it: Jira's through the outbox; one not uploaded yet is dropped,
   * its file kept on disk (held) so undo can attach it again.
   */
  const removeFile = (row: IssueAttachmentRow) => {
    if (isLocalAttachment(row.id)) {
      deps.files.release(row.id, {
        issueKey: row.issue_key,
        name: row.filename,
        type: row.mime_type,
        size: row.size,
      });
    }
    return deps.outbox.enqueue({
      issueKey: row.issue_key,
      kind: 'attachment.delete',
      target: row.id,
      payload: null,
      base: null,
      origin: 'app',
    });
  };
  const queueAttachment = (file: ReturnType<typeof newAttachment>) =>
    deps.outbox.enqueue({
      ...file,
      kind: 'attachment.add',
      base: null,
      origin: 'app',
    });

  /** An issue's links as stored (Jira's, and the app's waiting ones). */
  const storedLinks = (key: string) => {
    try {
      const raw = JSON.parse(deps.issues.row(key)?.raw ?? '{}') as {
        fields?: { issuelinks?: unknown };
      };
      const links = raw.fields?.issuelinks;
      return Array.isArray(links)
        ? (links as {
            id?: string;
            type?: Partial<IssueLinkType>;
            inwardIssue?: { key?: string };
            outwardIssue?: { key?: string };
          }[])
        : [];
    } catch {
      return [];
    }
  };
  // A link to add: its type as the site names it, the other issue as
  // stored; made once, so redo adds the same.
  const newRelation = ({
    key,
    otherKey,
    type,
    side,
  }: MutationParams<'issueRelationAdd'>) => {
    const issueKey = key.trim().toUpperCase();
    const other = otherKey.trim().toUpperCase();
    if (issueKey === other)
      throw new Error('An issue can’t be linked to itself.');
    if (!deps.issues.row(issueKey))
      throw new Error(`${issueKey} isn’t stored.`);
    const wanted = type.trim().toLowerCase();
    const linkType = [...deps.linkTypes(), ...DEFAULT_LINK_TYPES].find(
      (known) => known.name.toLowerCase() === wanted,
    );
    if (!linkType) throw new Error(`No link type “${type}” on this site.`);
    const there = storedLinks(issueKey).some(
      (link) =>
        link.type?.name === linkType.name &&
        (isSymmetric(linkType)
          ? link.inwardIssue?.key === other || link.outwardIssue?.key === other
          : (side === 'inward' ? link.inwardIssue : link.outwardIssue)?.key ===
            other),
    );
    if (there)
      throw new Error(
        `${issueKey} is already linked: ${relationOf(linkType, side)} ${other}.`,
      );
    const payload: RelationPayload = {
      type: linkType,
      side,
      other: relationRef(deps.issues, other),
    };
    return { issueKey, target: `local:${newId()}`, payload };
  };
  const queueRelation = (link: ReturnType<typeof newRelation>) =>
    deps.outbox.enqueue({
      ...link,
      kind: 'relation.add',
      base: null,
      origin: 'app',
    });
  // A stored link to remove, as its issue lists it.
  const storedRelation = ({
    key,
    id,
  }: MutationParams<'issueRelationRemove'>) => {
    const issueKey = key.trim().toUpperCase();
    const link = storedLinks(issueKey).find((entry) => entry.id === id);
    const side: LinkSide = link?.inwardIssue ? 'inward' : 'outward';
    const other = (side === 'inward' ? link?.inwardIssue : link?.outwardIssue)
      ?.key;
    if (!link || !other) throw new Error(`No such link on ${issueKey}.`);
    const name = link.type?.name ?? 'Relates';
    const payload: RelationPayload = {
      type: {
        name,
        inward: link.type?.inward ?? name,
        outward: link.type?.outward ?? name,
      },
      side,
      other: relationRef(deps.issues, other),
    };
    return { issueKey, target: id, payload };
  };
  const queueRelationDelete = (link: ReturnType<typeof storedRelation>) =>
    deps.outbox.enqueue({
      ...link,
      kind: 'relation.delete',
      base: link.payload,
      origin: 'app',
    });

  return {
    issueMarkSeen: {
      run: ({ key }) => {
        const at = now();
        deps.issues.markSeen(key, at);
        // Opening keeps a looked-up issue stored another month.
        deps.issues.touch('searched', key, at);
      },
    },
    issueLinkAdd: {
      run: (params) => deps.issueLinks.put(newLink(params)),
      undoable: (params) => {
        const row = newLink(params);
        return {
          label: `Add link to ${row.issue_key}`,
          done: `Added link to ${row.issue_key}`,
          capture: () => () => deps.issueLinks.remove(row.id),
          apply: () => deps.issueLinks.put(row),
        };
      },
    },
    issueLinkRemove: {
      run: (params) => {
        const row = linkOf(params);
        if (row) deps.issueLinks.remove(row.id);
      },
      undoable: (params) => {
        const row = linkOf(params);
        if (!row) return null;
        return {
          label: `Remove link from ${row.issue_key}`,
          done: `Removed link from ${row.issue_key}`,
          capture: () => () => deps.issueLinks.put(row),
          apply: () => deps.issueLinks.remove(row.id),
        };
      },
    },
    issueCommentAdd: {
      run: (params) => void queueComment(newComment(params)),
      undoable: (params) => {
        // Made once, so redo posts the same local comment again.
        const comment = newComment(params);
        let op: number | null = null;
        // The files it attached go with it.
        const files: AttachedFile[] = [];
        return {
          label: `Comment on ${comment.issueKey}`,
          done: `Commented on ${comment.issueKey}`,
          capture: () =>
            revertOutboxWrite(() => detachFiles(files), {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Jira has it (or is taking it): delete it there too. A delete
              // queued behind a push in flight follows Jira's id once known.
              queueInverse: () => {
                const id = deps.outbox.jiraId(comment.target) ?? comment.target;
                deps.outbox.enqueue({
                  issueKey: comment.issueKey,
                  kind: 'comment.delete',
                  target: id,
                  payload: null,
                  base: null,
                  origin: 'app',
                });
              },
            }),
          apply: () => {
            op = queueComment(comment, files);
          },
        };
      },
    },
    // Not undoable: once Jira has it, an issue isn't taken back from here.
    // While it waits, the list of changes can discard it.
    issueCreate: {
      run: (params) => {
        if (!isLocalIssueKey(params.key)) {
          throw new Error('Not a new issue key.');
        }
        const summary = params.summary.replace(/\s+/g, ' ').trim();
        if (!summary) throw new Error('A new issue needs a title.');
        const projectKey = params.projectKey.trim().toUpperCase();
        const description =
          params.description === undefined || params.description === null
            ? null
            : (richText(params.description)?.adf ?? null);
        const epicKey = params.epicKey?.trim().toUpperCase() || null;
        const epic = epicKey
          ? deps.issues.byKeys([epicKey]).get(epicKey)
          : null;
        const me = deps.me();
        const payload: IssueCreatePayload = {
          projectKey,
          type: params.type,
          status: deps.firstStatus(projectKey),
          summary: summary.slice(0, 255),
          description,
          assignee: params.assignToMe ? me : null,
          reporter: me,
          epic: epicKey
            ? { key: epicKey, summary: epic?.summary ?? epicKey }
            : null,
        };
        deps.outbox.enqueue({
          issueKey: params.key,
          kind: 'issue.create',
          target: params.key,
          payload,
          base: null,
          origin: 'app',
        });
      },
    },
    // Once queued for Jira, a published draft is a new issue like any.
    issueDraftPublish: {
      run: ({ keys }) => {
        if (deps.outbox.publishDrafts(keys).length === 0) {
          throw new Error('No draft to publish.');
        }
      },
    },
    issueDraftDiscard: {
      run: ({ keys }) => void deps.outbox.discardDrafts(keys),
      undoable: ({ keys }) => {
        const drafts = keys.filter(isDraftIssueKey);
        if (drafts.length === 0) return null;
        const name =
          drafts.length === 1
            ? `draft “${deps.issues.byKeys(drafts).get(drafts[0])?.summary ?? 'Untitled'}”`
            : `${drafts.length} drafts`;
        let ops: ReturnType<typeof deps.outbox.discardDrafts> = [];
        return {
          label: `Discard ${name}`,
          done: `Discarded ${name}`,
          capture: () => () => deps.outbox.restoreDrafts(ops),
          apply: () => {
            ops = deps.outbox.discardDrafts(drafts);
          },
          afterUndo:
            drafts.length === 1
              ? { id: 'issue.open', params: { key: drafts[0] } }
              : undefined,
        };
      },
    },
    issueRelationAdd: {
      run: (params) => {
        queueRelation(newRelation(params));
      },
      undoable: (params) => {
        const link = newRelation(params);
        const words = `${relationOf(link.payload.type, link.payload.side)} ${link.payload.other.key}`;
        let op: number | null = null;
        return {
          label: `Link ${link.issueKey}: ${words}`,
          done: `Linked ${link.issueKey}: ${words}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Jira has it (or it moved to the other issue): removed.
              queueInverse: () =>
                void queueRelationDelete({
                  ...link,
                  target: deps.outbox.jiraId(link.target) ?? link.target,
                }),
            }),
          apply: () => {
            op = queueRelation(link);
          },
        };
      },
    },
    issueRelationRemove: {
      run: (params) => {
        queueRelationDelete(storedRelation(params));
      },
      undoable: (params) => {
        const link = storedRelation(params);
        const words = `${relationOf(link.payload.type, link.payload.side)} ${link.payload.other.key}`;
        let op: number | null = null;
        return {
          label: `Remove link from ${link.issueKey}: ${words}`,
          done: `Removed link from ${link.issueKey}: ${words}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Gone from Jira (or never sent): linked again.
              queueInverse: () =>
                void queueRelation({
                  issueKey: link.issueKey,
                  target: `local:${newId()}`,
                  payload: link.payload,
                }),
            }),
          apply: () => {
            op = queueRelationDelete(link);
          },
        };
      },
    },
    issueAttachmentRemove: {
      run: (params) => void removeFile(storedFile(params)),
      undoable: (params) => {
        const file = storedFile(params);
        let op: number | null = null;
        return {
          label: `Remove ${file.filename} from ${file.issue_key}`,
          done: `Removed ${file.filename} from ${file.issue_key}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Never sent: it's attached again, from disk. Gone from Jira
              // already: the app has no copy to send back.
              queueInverse: () => {
                const held = isLocalAttachment(file.id)
                  ? deps.files.take(file.id)
                  : null;
                if (!held) return;
                queueAttachment({
                  issueKey: file.issue_key,
                  target: file.id,
                  payload: {
                    name: held.name,
                    type: held.type,
                    size: held.size,
                    author: deps.me(),
                  },
                });
              },
            }),
          apply: () => {
            op = removeFile(file);
          },
        };
      },
    },
    issueAttachmentHold: {
      run: (params) => {
        const file = newAttachment(params);
        deps.files.hold(file.target, params.data, {
          issueKey: file.issueKey,
          name: file.payload.name,
          type: file.payload.type,
          size: file.payload.size,
        });
      },
    },
    issueAttachmentAdd: {
      run: (params) => {
        const file = newAttachment(params);
        deps.files.save(file.target, params.data);
        queueAttachment(file);
      },
      undoable: (params) => {
        const file = newAttachment(params);
        // On disk once: redo uploads the same file again.
        deps.files.save(file.target, params.data);
        let op: number | null = null;
        return {
          label: `Attach ${file.payload.name} to ${file.issueKey}`,
          done: `Attached ${file.payload.name} to ${file.issueKey}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Jira has it: remove it there too.
              queueInverse: () =>
                void deps.outbox.enqueue({
                  issueKey: file.issueKey,
                  kind: 'attachment.delete',
                  target: deps.outbox.jiraId(file.target) ?? file.target,
                  payload: null,
                  base: null,
                  origin: 'app',
                }),
            }),
          apply: () => {
            op = queueAttachment(file);
          },
        };
      },
    },
    issueCommentEdit: {
      run: ({ key, id, body }) => {
        const row = storedComment(key, id);
        queueCommentEdit(row.issue_key, id, commentText(body));
      },
      undoable: ({ key, id, body }) => {
        const row = storedComment(key, id);
        const text = commentText(body);
        if (text.body === row.body_md) return null;
        const files: AttachedFile[] = [];
        return {
          label: `Edit comment on ${row.issue_key}`,
          done: `Edited comment on ${row.issue_key}`,
          capture: () => {
            const now = storedComment(key, id);
            const before: CommentEditPayload = {
              body: now.body_md,
              adf: parseAdf(now.body_adf),
            };
            return () => {
              queueCommentEdit(row.issue_key, id, before);
              detachFiles(files);
            };
          },
          apply: () => void queueCommentEdit(row.issue_key, id, text, files),
        };
      },
    },
    issueCommentDelete: {
      run: ({ key, id }) => {
        const row = storedComment(key, id);
        queueCommentDelete(row.issue_key, id);
      },
      undoable: ({ key, id }) => {
        const row = storedComment(key, id);
        let op: number | null = null;
        return {
          label: `Delete comment on ${row.issue_key}`,
          done: `Deleted comment on ${row.issue_key}`,
          capture: () =>
            revertOutboxWrite(() => undefined, {
              cancelPending: () => op !== null && deps.outbox.cancel(op),
              // Gone from Jira: post the same text again (a new comment).
              queueInverse: () =>
                void queueComment({
                  issueKey: row.issue_key,
                  target: `local:${newId()}`,
                  payload: {
                    body: row.body_md,
                    adf: parseAdf(row.body_adf),
                    author: deps.me(),
                  },
                }),
            }),
          apply: () => {
            op = queueCommentDelete(row.issue_key, id);
          },
        };
      },
    },
    issueSetField: {
      run: (params) => {
        const { key, id, value } = fieldEdit(params);
        queueField(key, id, value);
      },
      undoable: (params) => {
        const { key, id, value, name } = fieldEdit(params);
        if (sameFieldValue(id, currentField(key, id), value)) return null;
        const files: AttachedFile[] = [];
        return {
          label: `Change the ${name} of ${key}`,
          done: `Changed the ${name} of ${key}`,
          capture: () => {
            const before = currentField(key, id);
            return () => {
              queueField(key, id, before);
              detachFiles(files);
            };
          },
          apply: () => void queueField(key, id, value, files),
        };
      },
    },
    issueTransition: {
      run: (params) => {
        const { issueKey, status } = transition(params);
        queueStatus(issueKey, status);
      },
      undoable: (params) => {
        const { issueKey, status } = transition(params);
        if (currentStatus(issueKey)?.id === status.id) return null;
        return {
          // Undo moves it back; time logged with it stays logged.
          label: `Move ${issueKey} to ${status.name}`,
          done: `Moved ${issueKey} to ${status.name}`,
          capture: () => {
            const before = currentStatus(issueKey);
            return () => {
              if (before) queueStatus(issueKey, before);
            };
          },
          apply: () => void queueStatus(issueKey, status),
        };
      },
    },
    issueAssign: {
      run: (params) => {
        const { issueKey, person } = assignee(params);
        queueAssignee(issueKey, person);
      },
      undoable: (params) => {
        const { issueKey, person } = assignee(params);
        if ((currentAssignee(issueKey)?.id ?? null) === (person?.id ?? null))
          return null;
        const [label, done] = person
          ? [
              `Assign ${issueKey} to ${person.name}`,
              `Assigned ${issueKey} to ${person.name}`,
            ]
          : [`Unassign ${issueKey}`, `Unassigned ${issueKey}`];
        return {
          label,
          done,
          capture: () => {
            const before = currentAssignee(issueKey);
            return () => void queueAssignee(issueKey, before);
          },
          apply: () => void queueAssignee(issueKey, person),
        };
      },
    },
  };
}
