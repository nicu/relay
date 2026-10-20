import { addDays, dayStart } from '../../shared/calendar';
import type { WorklogRow } from '../db/worklogs';
import { adfText } from '../../shared/adf';
import type { JiraClient } from './client';

const PAGE_SIZE = 100;
/** Parallel per-issue worklog requests; keeps well under Jira's rate limits. */
const CONCURRENCY = 4;
/** `POST /worklog/list` takes at most this many ids. */
const LIST_SIZE = 1000;
/**
 * Pages of `GET /worklog/updated` (1000 ids each, site-wide) read before
 * giving up on the incremental path and reading each issue instead.
 */
const MAX_CHANGE_PAGES = 5;
/** A cursor older than this reads too much of the site's history: re-read. */
const MAX_CURSOR_AGE = 24 * 60 * 60 * 1000;
/**
 * `worklog/updated` skips the last minute before the request: the next
 * cursor starts this much before the fetch did, so nothing slips through.
 */
const CURSOR_OVERLAP = 2 * 60_000;
/**
 * The incremental path costs two or three requests (updated, deleted, list);
 * below this many truncated issues, reading each one is as cheap.
 */
const INCREMENTAL_MIN = 3;

export interface IssueFields {
  summary?: string;
  parent?: {
    key?: string;
    fields?: {
      summary?: string;
      issuetype?: { name?: string; hierarchyLevel?: number };
    };
  };
  /** Inline in searches: the first page of the issue's worklogs (all authors). */
  worklog?: { worklogs?: WorklogDto[]; total?: number };
}

export interface WorklogDto {
  id?: string;
  issueId?: string;
  author?: { accountId?: string };
  started?: string | Date;
  timeSpentSeconds?: number;
  comment?: unknown;
}

export interface WeekIssue {
  id: string;
  key: string;
  fields: IssueFields;
}

export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  work: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = [];
  let next = 0;
  const run = async () => {
    while (next < items.length) {
      const index = next++;
      results[index] = await work(items[index]);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

/** A week: its key (local Monday), and its local start and end. */
export interface WeekWindow {
  week: string;
  from: number;
  to: number;
  accountId: string;
}

function epicOf(fields: IssueFields) {
  const parentType = fields.parent?.fields?.issuetype;
  return fields.parent?.key &&
    (parentType?.hierarchyLevel === 1 || parentType?.name === 'Epic')
    ? { key: fields.parent.key, summary: fields.parent.fields?.summary ?? '' }
    : null;
}

/** The user's worklog started in the week → its row; anything else → null. */
export function toWorklogRow(
  window: WeekWindow,
  issue: WeekIssue,
  worklog: WorklogDto,
): WorklogRow | null {
  const started = worklog.started ? new Date(worklog.started).getTime() : NaN;
  if (
    !worklog.id ||
    worklog.author?.accountId !== window.accountId ||
    Number.isNaN(started) ||
    started < window.from ||
    started >= window.to
  ) {
    return null;
  }
  const epic = epicOf(issue.fields);
  return {
    id: worklog.id,
    week: window.week,
    issue_key: issue.key,
    issue_summary: issue.fields.summary ?? '',
    epic_key: epic?.key ?? null,
    epic_summary: epic?.summary ?? null,
    started_at: started,
    seconds: worklog.timeSpentSeconds ?? 0,
    comment: adfText(worklog.comment) || null,
    raw: JSON.stringify(worklog),
  };
}

const rowsOf = (window: WeekWindow, issue: WeekIssue, dtos: WorklogDto[]) =>
  dtos
    .map((dto) => toWorklogRow(window, issue, dto))
    .filter((row): row is WorklogRow => row !== null);

/** True when the search's inline worklogs are only part of the issue's. */
export function worklogsTruncated(fields: IssueFields) {
  const returned = fields.worklog?.worklogs?.length ?? 0;
  return (fields.worklog?.total ?? returned) > returned;
}

/** Worklogs changed (updated or deleted) since a cursor, site-wide. */
export interface WorklogChanges {
  /** Ids updated or deleted: their stored rows are no longer trusted. */
  touched: Set<string>;
  /** The updated ones, in full (all authors, all issues). */
  updated: WorklogDto[];
}

const issueIdOf = (row: WorklogRow) => {
  try {
    return (JSON.parse(row.raw) as { issueId?: string }).issueId;
  } catch {
    return undefined;
  }
};

/**
 * One truncated issue's rows from the last sync's, brought up to date with
 * the changes since: untouched rows stay (with the issue's current summary
 * and epic), changed ones are re-read, deleted ones drop out.
 */
export function mergeIssueWorklogs(
  window: WeekWindow,
  issue: WeekIssue,
  previous: WorklogRow[],
  changes: WorklogChanges,
): WorklogRow[] {
  const kept = previous
    .filter(
      (row) => issueIdOf(row) === issue.id && !changes.touched.has(row.id),
    )
    .map((row) => {
      const epic = epicOf(issue.fields);
      return {
        ...row,
        week: window.week,
        issue_key: issue.key,
        issue_summary: issue.fields.summary ?? '',
        epic_key: epic?.key ?? null,
        epic_summary: epic?.summary ?? null,
      };
    });
  return [
    ...kept,
    ...rowsOf(
      window,
      issue,
      changes.updated.filter((dto) => dto.issueId === issue.id),
    ),
  ];
}

/** Ids from `GET /worklog/updated` or `/deleted`, or null past the cap. */
async function changedIds(
  read: (since: number) => Promise<{
    values?: { worklogId?: number }[];
    lastPage?: boolean;
    until?: number;
  }>,
  since: number,
): Promise<number[] | null> {
  const ids: number[] = [];
  let from = since;
  for (let pages = 0; pages < MAX_CHANGE_PAGES; pages++) {
    const page = await read(from);
    for (const value of page.values ?? []) {
      if (value.worklogId !== undefined) ids.push(value.worklogId);
    }
    if (page.lastPage !== false || !page.values?.length || !page.until)
      return ids;
    from = page.until;
  }
  return null;
}

/** Changes since `since`, or null when there are too many to read cheaply. */
async function fetchWorklogChanges(
  client: JiraClient,
  since: number,
): Promise<WorklogChanges | null> {
  const updated = await changedIds(
    (from) =>
      client.issueWorklogs.getIdsOfWorklogsModifiedSince({ since: from }),
    since,
  );
  if (!updated) return null;
  const deleted = await changedIds(
    (from) =>
      client.issueWorklogs.getIdsOfWorklogsDeletedSince({ since: from }),
    since,
  );
  if (!deleted) return null;
  const worklogs: WorklogDto[] = [];
  const unique = [...new Set(updated)];
  for (let start = 0; start < unique.length; start += LIST_SIZE) {
    const page = await client.issueWorklogs.getWorklogsForIds({
      ids: unique.slice(start, start + LIST_SIZE),
    });
    worklogs.push(...(page as WorklogDto[]));
  }
  return {
    touched: new Set([...updated, ...deleted].map(String)),
    updated: worklogs,
  };
}

/** Every worklog of one issue started in the window (all authors). */
async function fetchIssueWorklogs(
  client: JiraClient,
  window: WeekWindow,
  key: string,
): Promise<WorklogDto[]> {
  const all: WorklogDto[] = [];
  for (let startAt = 0; ; startAt += PAGE_SIZE) {
    const page = await client.issueWorklogs.getIssueWorklog({
      issueIdOrKey: key,
      startedAfter: window.from - 1,
      startedBefore: window.to,
      startAt,
      maxResults: PAGE_SIZE,
    });
    const worklogs = (page.worklogs ?? []) as WorklogDto[];
    all.push(...worklogs);
    if (worklogs.length < PAGE_SIZE || startAt + PAGE_SIZE >= (page.total ?? 0))
      return all;
  }
}

export interface WeekWorklogs {
  rows: WorklogRow[];
  /** Where the next sync of this week may read changes from. */
  cursor: number;
}

/**
 * The user's worklogs started in the week beginning `week` (local Monday).
 *
 * One JQL search finds the issues and brings each one's first worklogs
 * inline; an issue whose worklogs all came inline needs nothing more. For the
 * rest (truncated), a sync after one of this week reads what changed
 * site-wide since `previous.since` (`worklog/updated`, `/deleted`, `/list`)
 * and merges it into the rows stored then; a first sync, an old cursor, or a
 * flood of changes reads each truncated issue's worklogs instead.
 */
export async function fetchWeekWorklogs(
  client: JiraClient,
  accountId: string,
  week: string,
  previous?: { since: number; rows: WorklogRow[] },
): Promise<WeekWorklogs> {
  const startedAt = Date.now();
  const window: WeekWindow = {
    week,
    accountId,
    from: dayStart(week),
    to: dayStart(addDays(week, 7)),
  };
  // worklogDate is in the Jira profile's time zone: widen by a day each side,
  // then keep only worklogs whose start falls in the local week.
  const jql = `worklogAuthor = currentUser() AND worklogDate >= "${addDays(week, -1)}" AND worklogDate <= "${addDays(week, 7)}"`;

  const issues: WeekIssue[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.issueSearch.searchIssues({
      jql,
      fields: ['summary', 'parent', 'worklog'],
      maxResults: PAGE_SIZE,
      nextPageToken,
    });
    for (const issue of page.issues ?? []) {
      if (issue.key && issue.id) {
        issues.push({
          id: issue.id,
          key: issue.key,
          fields: (issue.fields ?? {}) as IssueFields,
        });
      }
    }
    nextPageToken = page.isLast ? undefined : (page.nextPageToken ?? undefined);
  } while (nextPageToken);

  const rows: WorklogRow[] = [];
  const truncated: WeekIssue[] = [];
  for (const issue of issues) {
    if (worklogsTruncated(issue.fields)) truncated.push(issue);
    else
      rows.push(...rowsOf(window, issue, issue.fields.worklog?.worklogs ?? []));
  }

  if (truncated.length > 0) {
    const changes =
      previous &&
      truncated.length >= INCREMENTAL_MIN &&
      startedAt - previous.since < MAX_CURSOR_AGE
        ? await fetchWorklogChanges(client, previous.since)
        : null;
    if (changes && previous) {
      for (const issue of truncated) {
        rows.push(...mergeIssueWorklogs(window, issue, previous.rows, changes));
      }
    } else {
      const perIssue = await mapLimit(truncated, CONCURRENCY, async (issue) =>
        rowsOf(
          window,
          issue,
          await fetchIssueWorklogs(client, window, issue.key),
        ),
      );
      rows.push(...perIssue.flat());
    }
  }

  return {
    rows: rows.sort((a, b) => a.started_at - b.started_at),
    cursor: startedAt - CURSOR_OVERLAP,
  };
}
