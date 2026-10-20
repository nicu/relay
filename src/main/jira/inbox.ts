import type { InboxActor } from '../../shared/data/inbox';
import { INVOLVED_JQL, involvedKeptJql } from '../../shared/involvement';
import { isNoiseChange } from '../../shared/inbox-text';
import type { StoredEvent } from '../db/inbox';
import type { IssueCommentRow } from '../db/issue-details';
import type { IssueRow } from '../db/issues';
import { adfMentions, adfText } from '../../shared/adf';
import type { JiraClient } from './client';
import {
  isTruncated,
  toCommentRow,
  type CommentDto,
  type CommentPageDto,
} from './issue-details';
import { ISSUE_FIELDS, toIssueRow } from './issues';
import { mapLimit } from './worklogs';

/** Field changes too frequent to mean anything (board order). */
const IGNORED_FIELDS = new Set(['Rank']);
const PAGE_SIZE = 100;
const MAX_ISSUES = 500;
const CONCURRENCY = 4;
/** Keys per linked-issue `key in (...)` search: one page of results. */
const LINKED_BATCH = 100;
/** Newest comments read for a thread the search truncated. */
const TRUNCATED_COMMENTS = 50;
/** JQL dates use the Jira profile's time zone; ask a day early, filter exactly. */
const JQL_MARGIN = 24 * 60 * 60 * 1000;

interface UserDto {
  accountId?: string;
  displayName?: string;
  avatarUrls?: Record<string, string>;
}

interface HistoryDto {
  id?: string;
  author?: UserDto;
  created?: string;
  items?: {
    field?: string;
    fieldId?: string;
    fromString?: string | null;
    toString?: string | null;
    from?: string | null;
    to?: string | null;
  }[];
}

interface IssueDto {
  id?: string;
  key?: string;
  fields?: {
    created?: string;
    status?: { statusCategory?: { key?: string } };
    reporter?: UserDto | null;
    assignee?: UserDto | null;
    issuelinks?: {
      inwardIssue?: { key?: string };
      outwardIssue?: { key?: string };
    }[];
    comment?: CommentPageDto;
  };
  changelog?: { histories?: HistoryDto[] };
}

const toActor = (user: UserDto | null | undefined): InboxActor | undefined =>
  user?.accountId
    ? {
        id: user.accountId,
        name: user.displayName ?? user.accountId,
        avatarUrl: user.avatarUrls?.['48x48'],
      }
    : undefined;

const time = (value: string | Date | undefined) => {
  const at = value ? Date.parse(String(value)) : NaN;
  return Number.isNaN(at) ? 0 : at;
};

const jqlDate = (at: number) => {
  const d = new Date(at - JQL_MARGIN);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

async function search(
  client: JiraClient,
  jql: string,
  fields: string[],
  pageSize = PAGE_SIZE,
) {
  const issues: IssueDto[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.issueSearch.searchIssues({
      jql,
      fields,
      expand: 'changelog',
      maxResults: pageSize,
      nextPageToken,
    });
    issues.push(...((page.issues ?? []) as IssueDto[]));
    nextPageToken = page.isLast ? undefined : (page.nextPageToken ?? undefined);
  } while (nextPageToken && issues.length < MAX_ISSUES);
  return issues;
}

/**
 * The keys of the whole involved set within the keep window, to drop the
 * issues that left it (unassigned, unwatched, done long ago); an incremental
 * sync only sees issues that changed. Null when the set is too big to read
 * whole: then nothing is dropped.
 */
export async function fetchInvolvedKeys(
  client: JiraClient,
  keepDays: number,
): Promise<string[] | null> {
  const keys: string[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.issueSearch.searchIssues({
      jql: involvedKeptJql(keepDays),
      fields: ['status'],
      maxResults: PAGE_SIZE,
      nextPageToken,
    });
    for (const issue of page.issues ?? []) if (issue.key) keys.push(issue.key);
    nextPageToken = page.isLast ? undefined : (page.nextPageToken ?? undefined);
    if (nextPageToken && keys.length >= MAX_ISSUES) return null;
  } while (nextPageToken);
  return keys;
}

export interface InboxActivity {
  /** Involved issues updated since `since`, to keep their details current. */
  issues: IssueRow[];
  /** Events since `since`, including the user's own (`self: true`). */
  events: StoredEvent[];
  /**
   * The comments read per issue, as rows: the whole thread when `complete`,
   * else the newest ones (a truncated thread). For issues whose details are
   * already stored, to keep their panel current.
   */
  threads: { key: string; comments: IssueCommentRow[]; complete: boolean }[];
}

/**
 * Comment events since `since`, from the comments read for one issue: a
 * mention when the body @mentions the user (not their own), else a comment.
 */
export function commentEvents(
  key: string,
  comments: CommentDto[],
  me: string,
  since: number,
): StoredEvent[] {
  const events: StoredEvent[] = [];
  for (const comment of comments) {
    const actor = toActor(comment.author);
    const at = time(comment.created);
    if (!comment.id || at < since) continue;
    const self = actor?.id === me;
    events.push({
      id: `c:${comment.id}`,
      issueKey: key,
      type:
        !self && adfMentions(comment.body).includes(me) ? 'mention' : 'comment',
      actor,
      at,
      body: adfText(comment.body),
      ...(self ? { self: true } : {}),
    });
  }
  return events;
}

/**
 * The comments to read events from for one issue: the inline page, plus,
 * only when the search truncated it, the newest ones from `getComments`.
 */
export async function issueComments(
  client: JiraClient,
  key: string,
  page: CommentPageDto | undefined,
): Promise<{ comments: CommentDto[]; complete: boolean }> {
  const inline = page?.comments ?? [];
  if (!isTruncated(page)) return { comments: inline, complete: true };
  const newest = await client.issueComments.getComments({
    issueIdOrKey: key,
    orderBy: '-created',
    maxResults: TRUNCATED_COMMENTS,
  });
  const byId = new Map<string, CommentDto>();
  for (const dto of [...inline, ...((newest.comments ?? []) as CommentDto[])])
    if (dto.id) byId.set(dto.id, dto);
  return { comments: [...byId.values()], complete: false };
}

/**
 * What happened since `since` on issues the user is involved in: status
 * changes, assignments, other field changes, comments and mentions, and
 * status changes on the issues they link to. The user's own changes come back
 * marked `self`; rules decide what any of it means.
 *
 * `rebuild` (a sync from scratch): Inbox doesn't expire, so every
 * unresolved involved issue is read whatever its age, with its whole
 * history; resolved ones only from `since`.
 */
export async function fetchInboxActivity(
  client: JiraClient,
  me: string,
  since: number,
  options: {
    extraFields?: string[];
    rebuild?: boolean;
  } = {},
): Promise<InboxActivity> {
  const { extraFields = [], rebuild = false } = options;
  const updated = `updated >= "${jqlDate(since)}"`;
  const scope = rebuild ? `(statusCategory != Done OR ${updated})` : updated;
  const dtos = await search(
    client,
    `${INVOLVED_JQL} AND ${scope} ORDER BY updated DESC`,
    [...ISSUE_FIELDS, 'issuelinks', 'comment', ...extraFields],
  );

  /** How far back an issue's events count. */
  const floorOf = (dto: IssueDto) =>
    rebuild && dto.fields?.status?.statusCategory?.key !== 'done' ? 0 : since;

  const events: StoredEvent[] = [];
  const add = (event: StoredEvent, floor = since) => {
    if (event.at >= floor) events.push(event);
  };
  const linksTo = new Map<string, string[]>();

  for (const dto of dtos) {
    const key = dto.key;
    if (!key) continue;
    const floor = floorOf(dto);
    const keep = (event: StoredEvent) => add(event, floor);
    let assignedInHistory = false;
    for (const history of dto.changelog?.histories ?? []) {
      const actor = toActor(history.author);
      const at = time(history.created);
      const self = actor?.id === me ? { self: true } : {};
      for (const item of history.items ?? []) {
        if (!item.field || IGNORED_FIELDS.has(item.field)) continue;
        const id = `h:${history.id}:${item.field}`;
        const base = { id, issueKey: key, actor, at, ...self };
        const values = {
          from: item.fromString ?? undefined,
          to: item.toString ?? undefined,
        };
        if (isNoiseChange({ type: 'field', field: item.field, ...values })) {
          continue;
        }
        if (item.field === 'status') {
          keep({
            ...base,
            type: 'status',
            ...values,
            fromId: item.from ?? undefined,
            toId: item.to ?? undefined,
          });
        } else if (item.field === 'assignee' && item.to === me) {
          assignedInHistory = true;
          keep({ ...base, type: 'assigned' });
        } else {
          keep({
            ...base,
            type: 'field',
            field: item.field,
            fieldId: item.fieldId,
            ...values,
            // Account ids, so rules can match "Assigned to".
            ...(item.field === 'assignee'
              ? { fromId: item.from ?? undefined, toId: item.to ?? undefined }
              : {}),
          });
        }
      }
    }
    // Created by someone else straight onto the user's plate.
    const reporter = toActor(dto.fields?.reporter);
    if (
      !assignedInHistory &&
      dto.fields?.assignee?.accountId === me &&
      reporter &&
      reporter.id !== me
    ) {
      keep({
        id: `n:${key}`,
        issueKey: key,
        type: 'created',
        actor: reporter,
        at: time(dto.fields?.created),
      });
    }
    for (const link of dto.fields?.issuelinks ?? []) {
      const other = link.inwardIssue?.key ?? link.outwardIssue?.key;
      if (other) linksTo.set(other, [...(linksTo.get(other) ?? []), key]);
    }
  }

  // Comments: inline in the search; `getComments` only for truncated threads.
  const threads: InboxActivity['threads'] = [];
  await mapLimit(dtos, CONCURRENCY, async (dto) => {
    const key = dto.key;
    if (!key) return;
    const { comments, complete } = await issueComments(
      client,
      key,
      dto.fields?.comment,
    );
    const floor = floorOf(dto);
    for (const event of commentEvents(key, comments, me, floor)) {
      add(event, floor);
    }
    threads.push({
      key,
      comments: comments
        .map((comment) => toCommentRow(key, comment))
        .filter((row): row is IssueCommentRow => row !== null),
      complete,
    });
  });

  // Status changes on linked issues, credited to each involved issue.
  const linked = [...linksTo.keys()];
  for (let start = 0; start < linked.length; start += LINKED_BATCH) {
    const keys = linked.slice(start, start + LINKED_BATCH);
    // Only the changelog is read; `status` keeps the payload minimal.
    const others = await search(
      client,
      `key in (${keys.join(',')}) AND ${updated}`,
      ['status'],
      LINKED_BATCH,
    );
    for (const other of others) {
      if (!other.key) continue;
      for (const history of other.changelog?.histories ?? []) {
        const actor = toActor(history.author);
        const self = actor?.id === me ? { self: true } : {};
        for (const item of history.items ?? []) {
          if (item.field !== 'status') continue;
          for (const involved of linksTo.get(other.key) ?? []) {
            add({
              ...self,
              id: `l:${history.id}:${involved}`,
              issueKey: involved,
              type: 'link',
              actor,
              at: time(history.created),
              from: item.fromString ?? undefined,
              to: item.toString ?? undefined,
              fromId: item.from ?? undefined,
              toId: item.to ?? undefined,
              linkedKey: other.key,
            });
          }
        }
      }
    }
  }

  return {
    issues: dtos
      .map((dto) => toIssueRow(withoutComments(dto)))
      .filter((row): row is IssueRow => row !== null),
    events,
    threads,
  };
}

/** The issue without its inline comments, so `raw` stays as it was. */
function withoutComments(dto: IssueDto): IssueDto {
  if (!dto.fields || !('comment' in dto.fields)) return dto;
  const { comment: _comment, ...fields } = dto.fields;
  return { ...dto, fields };
}
