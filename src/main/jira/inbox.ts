import type { InboxActor } from '../../shared/data/inbox';
import {
  involvedJql,
  involvedKeptJql,
  workedOnKeptJql,
  mentionsMeJql,
} from '../../shared/involvement';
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
import { isApiError } from 'jira.js';
import { isIssueKey } from '../../shared/issue-key';
import { isRefusal } from './errors';
import { fetchChangelogs } from './status-history';

/** Field changes too frequent to mean anything (board order). */
const IGNORED_FIELDS = new Set(['Rank']);
const PAGE_SIZE = 100;
const MAX_ISSUES = 500;
const CONCURRENCY = 4;
/** Keys per linked-issue `key in (...)` search: one page of results. */
const LINKED_BATCH = 100;
/** Newest comments read for a thread the search truncated. */
const TRUNCATED_COMMENTS = 50;
/**
 * A quoted JQL date is in the Jira profile's time zone: asked by one, the
 * search is a day early and the events are filtered exactly.
 */
const JQL_MARGIN = 24 * 60 * 60 * 1000;
/** Refused: a time in milliseconds, so searches are by the day. */
const EXACT_REFUSED = 'refused:exactDate';
/** Refused: `updatedBy`, asked by a day. */
const UPDATED_BY_REFUSED = 'refused:updatedBy:day';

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

interface LinkDto {
  type?: { name?: string; inward?: string; outward?: string };
  inwardIssue?: { key?: string };
  outwardIssue?: { key?: string };
}

interface IssueDto {
  id?: string;
  key?: string;
  fields?: {
    created?: string;
    status?: { statusCategory?: { key?: string } };
    reporter?: UserDto | null;
    assignee?: UserDto | null;
    issuelinks?: LinkDto[];
    comment?: CommentPageDto;
    /** The description and rich-text fields, read for mention candidates. */
    [field: string]: unknown;
  };
  /** `total`: how many changes the issue has; a search may send fewer. */
  changelog?: { total?: number; histories?: HistoryDto[] };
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

/** Changed since `at`: unquoted, JQL reads milliseconds, whatever the zone. */
const changedSince = (at: number) => `updated >= ${Math.floor(at)}`;

/** A JQL date a day before `at` (JQL_MARGIN): callers filter exactly. */
export const jqlDate = (at: number) => {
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
  await completeChangelogs(client, issues);
  return issues;
}

/**
 * The changelogs a search cut short (`total` over what came) made whole
 * from `POST /changelog/bulkfetch`, in place: a first sync, a rebuild or a
 * long offline stretch then misses no change on a busy issue. A request
 * per 1000 such issues, none when nothing was cut.
 */
export async function completeChangelogs(
  client: JiraClient,
  dtos: IssueDto[],
): Promise<void> {
  const cut = dtos.filter(
    (dto) =>
      dto.id &&
      (dto.changelog?.total ?? 0) > (dto.changelog?.histories?.length ?? 0),
  );
  if (cut.length === 0) return;
  const logs = await fetchChangelogs(
    client,
    cut.map((dto) => dto.id!),
  );
  for (const dto of cut) {
    const histories = logs.get(dto.id!);
    if (!histories) continue;
    dto.changelog = {
      total: histories.length,
      histories: histories.map((history) => ({
        id: history.id,
        author: history.author,
        created:
          history.created instanceof Date
            ? history.created.toISOString()
            : String(history.created ?? ''),
        items: history.items,
      })),
    };
  }
}

/**
 * A keys-only search's ceiling: a request per 100, so 50 at most. Past it a
 * set isn't read whole.
 */
const MAX_KEYS = 5000;

/** Every issue a keys-only search finds, paged; null past `MAX_KEYS`. */
async function searchKeys(
  client: JiraClient,
  jql: string,
): Promise<{ id: string; key: string }[] | null> {
  const found: { id: string; key: string }[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.issueSearch.searchIssues({
      jql,
      fields: ['status'],
      maxResults: PAGE_SIZE,
      nextPageToken,
    });
    for (const issue of page.issues ?? [])
      if (issue.key && issue.id) found.push({ id: issue.id, key: issue.key });
    nextPageToken = page.isLast ? undefined : (page.nextPageToken ?? undefined);
    if (nextPageToken && found.length >= MAX_KEYS) return null;
  } while (nextPageToken);
  return found;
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
  const found = await searchKeys(client, involvedKeptJql(keepDays));
  return found && found.map((issue) => issue.key);
}

/**
 * The issues the user worked on (`workedOnKeptJql`), changed since `since`
 * when given, by id and key; null past `MAX_KEYS`.
 */
export const fetchWorkedOn = (
  client: JiraClient,
  keepDays: number,
  since?: number,
) => searchKeys(client, workedOnKeptJql(keepDays, since));

/**
 * When the changelog shows the user working on the issue, the latest time:
 * a change of theirs (a move, an edit, logged time), or the assignee
 * changing to or from them. Null when it shows none.
 */
export function workedAt(dto: unknown, me: string): number | null {
  const histories = (dto as IssueDto | null)?.changelog?.histories ?? [];
  let latest: number | null = null;
  for (const history of histories) {
    const theirs =
      history.author?.accountId === me ||
      (history.items ?? []).some(
        (item) =>
          item.fieldId === 'assignee' && (item.from === me || item.to === me),
      );
    if (!theirs) continue;
    const at = time(history.created);
    if (latest === null || at > latest) latest = at;
  }
  return latest;
}

export interface InboxActivity {
  /** Involved issues updated since `since`, to keep their details current. */
  issues: IssueRow[];
  /** The issues read whose changelog shows the user's work, by id, with its latest time. */
  worked: { id: string; at: number }[];
  /**
   * Issues outside the involved set where someone @mentioned the user (a
   * verified mention, or one already in the `mentioned` set), updated since.
   */
  mentioned: IssueRow[];
  /** Events since `since`, including the user's own (`self: true`). */
  events: StoredEvent[];
  /**
   * The comments read per issue, as rows: the whole thread when `complete`,
   * else the newest ones (a truncated thread). For issues whose details are
   * already stored, to keep their panel current.
   */
  threads: { key: string; comments: IssueCommentRow[]; complete: boolean }[];
  /** The linked issues that changed, with their status as it is now. */
  linked: { id?: string; key: string; fields: Record<string, unknown> }[];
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

/** Account ids a changelog value (wiki markup) mentions: `[~accountid:…]`. */
const MENTION_MARKUP = /\[~accountid:([^\]\s]+)\]/g;

export function markupMentions(value: string | null | undefined): string[] {
  // Only text: a payload's missing field may read as something inherited.
  if (typeof value !== 'string') return [];
  return [...value.matchAll(MENTION_MARKUP)].map((match) => match[1]);
}

/** A changelog value as plain text: mentions read `@you` / `@someone`. */
const markupText = (value: string, me: string) =>
  value
    .replace(MENTION_MARKUP, (_, id: string) =>
      id === me ? '@you' : '@someone',
    )
    .trim();

/** An involved issue's link to another, as the involved issue reads it. */
interface LinkFrom {
  key: string;
  linkType?: string;
  linkRelation?: string;
}

/**
 * Events from one issue's changelog: status changes, assignments (from and
 * to whom), @mentions added to the description or a rich-text field, and
 * other field changes. `assigned` says whether one handed it to the user.
 */
function changelogEvents(key: string, dto: IssueDto, me: string) {
  const events: StoredEvent[] = [];
  let assigned = false;
  for (const history of dto.changelog?.histories ?? []) {
    const actor = toActor(history.author);
    const at = time(history.created);
    const mine = actor?.id === me;
    const self = mine ? { self: true } : {};
    // One entry may change a field twice (two fix versions added): the
    // second and later rows get their value in the id, the first keeps its own.
    const seen = new Set<string>();
    for (const item of history.items ?? []) {
      if (!item.field || IGNORED_FIELDS.has(item.field)) continue;
      const first = `h:${history.id}:${item.field}`;
      const id = seen.has(first)
        ? `${first}:${item.to ?? ''}:${item.from ?? ''}`
        : first;
      seen.add(first);
      const base = { id, issueKey: key, actor, at, ...self };
      const values = {
        from: item.fromString ?? undefined,
        to: item.toString ?? undefined,
      };
      if (isNoiseChange({ type: 'field', field: item.field, ...values })) {
        continue;
      }
      if (item.field === 'status') {
        events.push({
          ...base,
          type: 'status',
          ...values,
          fromId: item.from ?? undefined,
          toId: item.to ?? undefined,
        });
      } else if (
        !mine &&
        markupMentions(item.toString).includes(me) &&
        !markupMentions(item.fromString).includes(me)
      ) {
        // Someone @mentioned the user in the description or a text field.
        events.push({
          ...base,
          type: 'mention',
          field: item.field,
          fieldId: item.fieldId,
          ...values,
          body: markupText(item.toString ?? '', me),
        });
      } else if (item.field === 'assignee') {
        // Names and account ids of both, so rules can tell "to me" from
        // "away from me".
        const people = {
          ...values,
          fromId: item.from ?? undefined,
          toId: item.to ?? undefined,
        };
        if (item.to === me) {
          assigned = true;
          events.push({ ...base, type: 'assigned', ...people });
        } else {
          events.push({
            ...base,
            type: 'field',
            field: item.field,
            fieldId: item.fieldId,
            ...people,
          });
        }
      } else {
        events.push({
          ...base,
          type: 'field',
          field: item.field,
          fieldId: item.fieldId,
          ...values,
        });
      }
    }
  }
  return { events, assigned };
}

/** Created by someone else straight onto the user's plate. */
function createdEvent(
  key: string,
  dto: IssueDto,
  me: string,
): StoredEvent | null {
  const reporter = toActor(dto.fields?.reporter);
  if (dto.fields?.assignee?.accountId !== me || !reporter || reporter.id === me)
    return null;
  return {
    id: `n:${key}`,
    issueKey: key,
    type: 'created',
    actor: reporter,
    at: time(dto.fields?.created),
    toId: me,
  };
}

/**
 * Mentions the changelog couldn't show, for an issue whose rich text was
 * read (`fields`: the description and rich-text fields, id and name): a
 * field whose current text @mentions the user turns its latest change by
 * someone else into a mention, or, never changed, the issue's creation by
 * someone else does.
 */
function adfMentionEvents(
  key: string,
  dto: IssueDto,
  me: string,
  events: StoredEvent[],
  fields: { id: string; name: string }[],
  changedField: ReadonlySet<string>,
) {
  const own = events.filter((event) => event.issueKey === key);
  for (const field of fields) {
    const value = dto.fields?.[field.id];
    if (!adfMentions(value).includes(me)) continue;
    const ofField = (event: StoredEvent) =>
      event.fieldId === field.id ||
      (field.id === 'description' && event.field === 'description');
    if (own.some((event) => event.type === 'mention' && ofField(event)))
      continue;
    const latest = own
      .filter((event) => event.type === 'field' && ofField(event))
      .at(-1);
    if (latest) {
      if (!latest.self) {
        latest.type = 'mention';
        latest.body = adfText(value);
      }
      continue;
    }
    // Changed before what's counted: told then, and no mention as created.
    if (changedField.has(`${key}:${field.id}`)) continue;
    const reporter = toActor(dto.fields?.reporter);
    if (!reporter || reporter.id === me) continue;
    events.push({
      id: `d:${key}:${field.id}`,
      issueKey: key,
      type: 'mention',
      actor: reporter,
      at: time(dto.fields?.created),
      field: field.name,
      fieldId: field.id,
      body: adfText(value),
    });
  }
}

/**
 * Issues where the user may have been @mentioned since `since`, on any
 * issue they can see: Jira's text search matches `~ currentUser()` against
 * mentions in comments, the description and text fields. Candidates only:
 * callers verify each mention by its account id. A site that refuses a
 * rich-text field in the query is asked again without them; a failed search
 * finds nothing (the inbox sync goes on).
 */
async function searchMentions(
  client: JiraClient,
  updated: string,
  fields: string[],
  richFieldIds: string[],
  refusals?: Refusals,
) {
  const jql = (ids: string[]) =>
    `${mentionsMeJql(ids)} AND ${updated} ORDER BY updated DESC`;
  const id = `refused:mentions:${richFieldIds.join()}`;
  const asked = refusals?.has(id) ? [] : richFieldIds;
  try {
    return await search(client, jql(asked), fields);
  } catch (error) {
    let failure = error;
    if (asked.length > 0 && isApiError(error) && error.status === 400) {
      refusals?.add(id);
      try {
        return await search(client, jql([]), fields);
      } catch (retry) {
        failure = retry;
      }
    }
    // Only what Jira refuses is passed over: after any other failure the
    // next sync must look from the same time, or those mentions are lost.
    if (!isRefusal(failure)) throw failure;
    refusals?.refused?.('the mentions search; no mentions were read', failure);
    return [];
  }
}

/** What Jira refused, remembered: asked the other way straight off. */
export interface Refusals {
  has(id: string): boolean;
  add(id: string): void;
  /** Jira refused `what`; it was read another way (the error log's). */
  refused?(what: string, error: unknown): void;
}

/** A stored issue whose links are looked through for status changes. */
export interface LinkingIssue {
  key: string;
  links: unknown;
}

/**
 * Between full passes: only what changed since `since` is searched for. An
 * issue changing doesn't touch those it links to, so `linking` are the
 * stored ones whose linked issues are looked at too: those the last full
 * pass found, and read since.
 */
export interface ChangedOnly {
  linking: readonly LinkingIssue[];
  refusals?: Refusals;
}

/**
 * A full pass also takes in what search showed too late for the reads
 * since the last one: from `since`, for `known` issues (the user's before
 * this read), past what was `seen` of each; and what's aimed at the user
 * (assigned, mentioned) whoever's it was.
 */
export interface Missed {
  since: number;
  known: ReadonlySet<string>;
  seen: Readonly<Record<string, number>>;
}

export interface MentionOptions {
  refusals?: Refusals;
  /** Issues already in the `mentioned` set: their later activity counts. */
  known: ReadonlySet<string>;
  /** The site's rich-text fields, also searched and checked for mentions. */
  richFields: { id: string; name: string }[];
}

/**
 * These linked issues' changelogs, those that changed. A key Jira no longer
 * has refuses the whole search: they're then fetched by key, which skips it.
 */
async function searchLinked(
  client: JiraClient,
  keys: string[],
  updated: string,
  refusals?: Refusals,
) {
  try {
    // Only the changelog is read; `status` keeps the payload minimal.
    return await search(
      client,
      `key in (${keys.join(',')}) AND ${updated}`,
      ['status'],
      LINKED_BATCH,
    );
  } catch (error) {
    if (!isApiError(error) || error.status !== 400) throw error;
    refusals?.refused?.('the linked issues’ search; fetched by key', error);
    const found = await client.issues.bulkFetchIssues({
      issueIdsOrKeys: keys,
      fields: ['status'],
      expand: ['changelog'],
    });
    const dtos = (found.issues ?? []) as IssueDto[];
    await completeChangelogs(client, dtos);
    return dtos;
  }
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
 *
 * `mentions`: also issues outside the involved set where someone
 * @mentioned the user since `since` (`mentioned`): a new one brings its
 * verified mentions and what followed the first; one already in the set,
 * everything since `since`.
 */
export async function fetchInboxActivity(
  client: JiraClient,
  me: string,
  since: number,
  options: {
    extraFields?: string[];
    rebuild?: boolean;
    mentions?: MentionOptions;
    changed?: ChangedOnly;
    missed?: Missed;
  },
): Promise<InboxActivity> {
  const {
    extraFields = [],
    rebuild = false,
    mentions,
    changed,
    missed,
  } = options;
  const byDay = `updated >= "${jqlDate(missed?.since ?? since)}"`;
  const listFields = [...ISSUE_FIELDS, 'issuelinks', 'comment', ...extraFields];
  const searchInvolved = (scope: string) =>
    search(
      client,
      `${involvedJql()} AND ${scope} ORDER BY updated DESC`,
      listFields,
    );
  let updated = byDay;
  let involvedDtos: IssueDto[];
  if (changed && !changed.refusals?.has(EXACT_REFUSED)) {
    try {
      involvedDtos = await searchInvolved(changedSince(since));
      updated = changedSince(since);
    } catch (error) {
      if (!isApiError(error) || error.status !== 400) throw error;
      involvedDtos = await searchInvolved(byDay);
      // Kept only once the same search by the day was answered.
      changed.refusals?.add(EXACT_REFUSED);
      changed.refusals?.refused?.('exact times; read by the day', error);
    }
  } else {
    involvedDtos = await searchInvolved(
      rebuild ? `(statusCategory != Done OR ${byDay})` : byDay,
    );
  }
  const involvedKeys = new Set(involvedDtos.map((dto) => dto.key));

  // Rich text read for mention candidates only, to verify by account id.
  const richFields = mentions?.richFields ?? [];
  const textFields = [
    { id: 'description', name: 'description' },
    ...richFields,
  ];
  const mentionDtos = mentions
    ? (
        await searchMentions(
          client,
          updated,
          [...listFields, ...textFields.map((field) => field.id)],
          richFields.map((field) => field.id),
          mentions.refusals,
        )
      ).filter((dto) => dto.key && !involvedKeys.has(dto.key))
    : [];
  const mentionKeys = new Set(mentionDtos.map((dto) => dto.key));
  const dtos = [...involvedDtos, ...mentionDtos];

  /** How far back what happened to one of the user's issues counts. */
  const floorFor = (key: string) => {
    if (!missed?.known.has(key)) return since;
    const seen = missed.seen[key];
    const from =
      seen === undefined ? missed.since : Math.max(missed.since, seen + 1);
    return Math.min(since, from);
  };
  /** How far back an issue's events count. */
  const floorOf = (dto: IssueDto) =>
    rebuild &&
    involvedKeys.has(dto.key) &&
    dto.fields?.status?.statusCategory?.key !== 'done'
      ? 0
      : floorFor(dto.key ?? '');

  const events: StoredEvent[] = [];
  const add = (event: StoredEvent, floor = since) => {
    const aimed =
      event.type === 'assigned' ||
      event.type === 'created' ||
      event.type === 'mention';
    const from =
      missed && aimed && !event.self ? Math.min(floor, missed.since) : floor;
    if (event.at >= from) events.push(event);
  };
  const linksTo = new Map<string, LinkFrom[]>();
  const addLinks = (key: string, links: LinkDto[]) => {
    for (const link of links) {
      // `outwardIssue`: this issue → other ("blocks"); `inwardIssue`:
      // other → this issue ("is blocked by").
      const other = link.outwardIssue?.key ?? link.inwardIssue?.key;
      if (!other) continue;
      const known = linksTo.get(other) ?? [];
      // One per issue pair: the first link Jira lists.
      if (known.some((entry) => entry.key === key)) continue;
      linksTo.set(other, [
        ...known,
        {
          key,
          linkType: link.type?.name,
          linkRelation: link.outwardIssue?.key
            ? link.type?.outward
            : link.type?.inward,
        },
      ]);
    }
  };
  /** Issues whose changelog touched the field, at any time. */
  const changedField = new Set<string>();

  for (const dto of dtos) {
    const key = dto.key;
    if (!key) continue;
    const floor = floorOf(dto);
    const changes = changelogEvents(key, dto, me);
    for (const event of changes.events) {
      add(event, floor);
      if (event.field) changedField.add(`${key}:${event.field}`);
      if (event.fieldId) changedField.add(`${key}:${event.fieldId}`);
    }
    const created = changes.assigned ? null : createdEvent(key, dto, me);
    if (created) add(created, floor);
    addLinks(key, dto.fields?.issuelinks ?? []);
  }
  // Read just now, an issue's links are its own; else those stored.
  const readNow = new Set(dtos.map((dto) => dto.key));
  // (A stored one may also link to an issue not in Jira yet.)
  const inJira = (link: LinkDto) =>
    isIssueKey(link?.outwardIssue?.key ?? link?.inwardIssue?.key ?? '');
  for (const { key, links } of changed?.linking ?? [])
    if (!readNow.has(key) && Array.isArray(links))
      addLinks(key, (links as LinkDto[]).filter(inJira));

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

  for (const dto of mentionDtos) {
    if (dto.key)
      adfMentionEvents(dto.key, dto, me, events, textFields, changedField);
  }

  // Status changes on linked issues, credited to each involved issue with
  // the link as that issue reads it.
  const linked = [...linksTo.keys()];
  const linkedNow: InboxActivity['linked'] = [];
  for (let start = 0; start < linked.length; start += LINKED_BATCH) {
    const keys = linked.slice(start, start + LINKED_BATCH);
    // Only the changelog is read; `status` keeps the payload minimal.
    const others = await searchLinked(
      client,
      keys,
      updated,
      mentions?.refusals ?? changed?.refusals,
    );
    for (const other of others) {
      if (!other.key) continue;
      const status = other.fields?.status;
      if (status)
        linkedNow.push({ id: other.id, key: other.key, fields: { status } });
      for (const history of other.changelog?.histories ?? []) {
        const actor = toActor(history.author);
        const self = actor?.id === me ? { self: true } : {};
        for (const item of history.items ?? []) {
          if (item.field !== 'status') continue;
          for (const link of linksTo.get(other.key) ?? []) {
            add(
              {
                ...self,
                id: `l:${history.id}:${link.key}`,
                issueKey: link.key,
                type: 'link',
                actor,
                at: time(history.created),
                from: item.fromString ?? undefined,
                to: item.toString ?? undefined,
                fromId: item.from ?? undefined,
                toId: item.to ?? undefined,
                linkedKey: other.key,
                linkType: link.linkType,
                linkRelation: link.linkRelation,
              },
              floorFor(link.key),
            );
          }
        }
      }
    }
  }

  // A new mention candidate stays only with a verified mention by someone
  // else, and brings only what happened from the first one on.
  const firstMention = new Map<string, number>();
  for (const event of events) {
    if (event.type !== 'mention' || event.self) continue;
    if (!mentionKeys.has(event.issueKey)) continue;
    const at = firstMention.get(event.issueKey);
    if (at === undefined || event.at < at)
      firstMention.set(event.issueKey, event.at);
  }
  const isKnown = (key: string) => mentions?.known.has(key) ?? false;
  const kept = (key: string | undefined): key is string =>
    !!key && (!mentionKeys.has(key) || isKnown(key) || firstMention.has(key));
  const keptEvents = events.filter((event) => {
    if (!kept(event.issueKey)) return false;
    const first = firstMention.get(event.issueKey);
    return isKnown(event.issueKey) || first === undefined || event.at >= first;
  });

  const rowsOf = (list: IssueDto[]) =>
    list
      .filter((dto) => kept(dto.key))
      .map((dto) => toIssueRow(withoutBodies(dto, textFields, extraFields)))
      .filter((row): row is IssueRow => row !== null);

  const worked = [...involvedDtos, ...mentionDtos].flatMap((dto) => {
    const at = dto.id && kept(dto.key) ? workedAt(dto, me) : null;
    return at === null ? [] : [{ id: dto.id!, at }];
  });

  return {
    issues: rowsOf(involvedDtos),
    mentioned: rowsOf(mentionDtos),
    worked,
    events: keptEvents,
    threads: threads.filter((thread) => kept(thread.key)),
    linked: linkedNow,
  };
}

/**
 * The issue without its inline comments and the rich text read only to
 * verify mentions, so `raw` stays as light as a list sync's.
 */
function withoutBodies(
  dto: IssueDto,
  textFields: { id: string }[],
  extraFields: string[],
): IssueDto {
  if (!dto.fields) return dto;
  const fields: NonNullable<IssueDto['fields']> = { ...dto.fields };
  delete fields.comment;
  for (const field of textFields)
    if (!extraFields.includes(field.id)) delete fields[field.id];
  return { ...dto, fields };
}

/** Created by the user. */
function ownCreatedEvent(
  key: string,
  dto: IssueDto,
  me: string,
): StoredEvent | null {
  const reporter = toActor(dto.fields?.reporter);
  if (reporter?.id !== me) return null;
  return {
    id: `n:${key}`,
    issueKey: key,
    type: 'created',
    actor: reporter,
    at: time(dto.fields?.created),
    self: true,
  };
}

/**
 * The user's own activity since `since`, for Activity (docs/plans/activity.md):
 * their status and field changes, comments and created issues, on any issue
 * they changed (`updatedBy`, which takes an account id, not
 * `currentUser()`) or watch. A site that refuses `updatedBy` is
 * asked about watched issues only. `updatedBy` takes whole days; `changed`
 * narrows it all to what changed since `since`, as the user's change does.
 */
export async function fetchOwnActivity(
  client: JiraClient,
  me: string,
  since: number,
  refusals?: Refusals,
  { changed = false } = {},
): Promise<StoredEvent[]> {
  const date = jqlDate(since);
  const watched = '(watcher = currentUser() OR reporter = currentUser())';
  const byUser = `issue in updatedBy("${me}", "${date.split(' ')[0]}")`;
  const fields = ['created', 'reporter', 'comment'];
  const read = (jql: string) =>
    search(client, `${jql} ORDER BY updated DESC`, fields);
  const byDay = `${watched} AND updated >= "${date}"`;
  const withUser = !refusals?.has(UPDATED_BY_REFUSED);
  const readByDay = async () => {
    if (!withUser) return read(byDay);
    try {
      return await read(`(${byUser} OR ${byDay})`);
    } catch (error) {
      if (!isRefusal(error)) throw error;
      refusals?.add(UPDATED_BY_REFUSED);
      refusals?.refused?.('updatedBy; read watched issues', error);
      return read(byDay);
    }
  };
  let dtos: IssueDto[];
  if (changed && !refusals?.has(EXACT_REFUSED)) {
    const whose = withUser ? `(${byUser} OR ${watched})` : watched;
    try {
      dtos = await read(`${whose} AND ${changedSince(since)}`);
    } catch (error) {
      if (!isApiError(error) || error.status !== 400) throw error;
      dtos = await readByDay();
      // It was the time, unless `updatedBy` is what was refused just now.
      if (withUser === !refusals?.has(UPDATED_BY_REFUSED))
        refusals?.add(EXACT_REFUSED);
    }
  } else dtos = await readByDay();
  const events: StoredEvent[] = [];
  const add = (event: StoredEvent | null) => {
    if (event?.self && event.at >= since) events.push(event);
  };
  await mapLimit(dtos, CONCURRENCY, async (dto) => {
    const key = dto.key;
    if (!key) return;
    changelogEvents(key, dto, me).events.forEach(add);
    add(ownCreatedEvent(key, dto, me));
    const { comments } = await issueComments(client, key, dto.fields?.comment);
    commentEvents(key, comments, me, since).forEach(add);
  });
  return events;
}
