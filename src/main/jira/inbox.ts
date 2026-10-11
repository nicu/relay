import type { InboxActor } from '../../shared/data/inbox';
import type { StoredEvent } from '../db/inbox';
import type { IssueRow } from '../db/issues';
import { adfMentions, adfText } from './adf';
import type { JiraClient } from './client';
import { ISSUE_FIELDS, toIssueRow } from './issues';
import { mapLimit } from './worklogs';

/** Issues the user is involved in: assigned, reported and, optionally, watched. */
const involvedJql = (includeWatching: boolean) =>
  includeWatching
    ? '(assignee = currentUser() OR reporter = currentUser() OR watcher = currentUser())'
    : '(assignee = currentUser() OR reporter = currentUser())';
/** Field changes too frequent to mean anything (board order). */
const IGNORED_FIELDS = new Set(['Rank']);
const PAGE_SIZE = 100;
const MAX_ISSUES = 500;
const CONCURRENCY = 4;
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
    reporter?: UserDto | null;
    assignee?: UserDto | null;
    issuelinks?: {
      inwardIssue?: { key?: string };
      outwardIssue?: { key?: string };
    }[];
  };
  changelog?: { histories?: HistoryDto[] };
}

interface CommentDto {
  id?: string;
  author?: UserDto;
  created?: string;
  body?: unknown;
}

const toActor = (user: UserDto | null | undefined): InboxActor | undefined =>
  user?.accountId
    ? {
        id: user.accountId,
        name: user.displayName ?? user.accountId,
        avatarUrl: user.avatarUrls?.['48x48'],
      }
    : undefined;

const time = (value: string | undefined) => {
  const at = value ? Date.parse(value) : NaN;
  return Number.isNaN(at) ? 0 : at;
};

const jqlDate = (at: number) => {
  const d = new Date(at - JQL_MARGIN);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}/${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

async function search(client: JiraClient, jql: string, fields: string[]) {
  const issues: IssueDto[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.issueSearch.searchIssues({
      jql,
      fields,
      expand: 'changelog',
      maxResults: PAGE_SIZE,
      nextPageToken,
    });
    issues.push(...((page.issues ?? []) as IssueDto[]));
    nextPageToken = page.isLast ? undefined : (page.nextPageToken ?? undefined);
  } while (nextPageToken && issues.length < MAX_ISSUES);
  return issues;
}

export interface InboxActivity {
  /** Involved issues updated since `since`, to keep their details current. */
  issues: IssueRow[];
  /** Events since `since`, including the user's own (`self: true`). */
  events: StoredEvent[];
}

/**
 * What happened since `since` on issues the user is involved in: status
 * changes, assignments, other field changes, comments and mentions, and
 * status changes on the issues they link to. The user's own changes come back
 * marked `self`; rules decide what any of it means.
 */
export async function fetchInboxActivity(
  client: JiraClient,
  me: string,
  since: number,
  options: { extraFields?: string[]; includeWatching?: boolean } = {},
): Promise<InboxActivity> {
  const { extraFields = [], includeWatching = true } = options;
  const updated = `updated >= "${jqlDate(since)}"`;
  const dtos = await search(
    client,
    `${involvedJql(includeWatching)} AND ${updated} ORDER BY updated DESC`,
    [...ISSUE_FIELDS, 'issuelinks', ...extraFields],
  );

  const events: StoredEvent[] = [];
  const add = (event: StoredEvent) => {
    if (event.at >= since) events.push(event);
  };
  const linksTo = new Map<string, string[]>();

  for (const dto of dtos) {
    const key = dto.key;
    if (!key) continue;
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
        if (item.field === 'status') {
          add({
            ...base,
            type: 'status',
            ...values,
            fromId: item.from ?? undefined,
            toId: item.to ?? undefined,
          });
        } else if (item.field === 'assignee' && item.to === me) {
          assignedInHistory = true;
          add({ ...base, type: 'assigned' });
        } else {
          add({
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
      add({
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

  // Comments: newest first, stop at `since`.
  await mapLimit(dtos, CONCURRENCY, async (dto) => {
    if (!dto.key) return;
    const page = await client.issueComments.getComments({
      issueIdOrKey: dto.key,
      orderBy: '-created',
      maxResults: 50,
    });
    for (const comment of (page.comments ?? []) as CommentDto[]) {
      const actor = toActor(comment.author);
      const at = time(comment.created);
      if (!comment.id || at < since) continue;
      const self = actor?.id === me;
      add({
        id: `c:${comment.id}`,
        issueKey: dto.key,
        type:
          !self && adfMentions(comment.body).includes(me)
            ? 'mention'
            : 'comment',
        actor,
        at,
        body: adfText(comment.body),
        ...(self ? { self: true } : {}),
      });
    }
  });

  // Status changes on linked issues, credited to each involved issue.
  const linked = [...linksTo.keys()];
  for (let start = 0; start < linked.length; start += 50) {
    const keys = linked.slice(start, start + 50);
    const others = await search(
      client,
      `key in (${keys.join(',')}) AND ${updated}`,
      ['status'],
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
      .map((dto) => toIssueRow(dto))
      .filter((row): row is IssueRow => row !== null),
    events,
  };
}
