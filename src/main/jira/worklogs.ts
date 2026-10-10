import { addDays, dayStart } from '../../shared/calendar';
import type { WorklogRow } from '../db/worklogs';
import type { JiraClient } from './client';

const PAGE_SIZE = 100;
/** Parallel per-issue worklog requests; keeps well under Jira's rate limits. */
const CONCURRENCY = 4;

interface IssueFields {
  summary?: string;
  parent?: {
    key?: string;
    fields?: {
      summary?: string;
      issuetype?: { name?: string; hierarchyLevel?: number };
    };
  };
}

interface WorklogDto {
  id?: string;
  author?: { accountId?: string };
  started?: string | Date;
  timeSpentSeconds?: number;
  comment?: unknown;
}

/** Plain text from an Atlassian Document Format value. */
function adfText(node: unknown): string {
  if (!node || typeof node !== 'object') return '';
  const { text, content } = node as { text?: string; content?: unknown[] };
  if (typeof text === 'string') return text;
  return (content ?? []).map(adfText).join(' ').replace(/\s+/g, ' ').trim();
}

async function mapLimit<T, R>(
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

/**
 * The user's worklogs started in the week beginning `week` (local Monday).
 * Finds the issues with JQL, then reads each issue's worklogs in that window.
 */
export async function fetchWeekWorklogs(
  client: JiraClient,
  accountId: string,
  week: string,
): Promise<WorklogRow[]> {
  const from = dayStart(week);
  const to = dayStart(addDays(week, 7));
  // worklogDate is in the Jira profile's time zone: widen by a day each side,
  // then keep only worklogs whose start falls in the local week.
  const jql = `worklogAuthor = currentUser() AND worklogDate >= "${addDays(week, -1)}" AND worklogDate <= "${addDays(week, 7)}"`;

  const issues: { key: string; fields: IssueFields }[] = [];
  let nextPageToken: string | undefined;
  do {
    const page = await client.issueSearch.searchIssues({
      jql,
      fields: ['summary', 'parent'],
      maxResults: PAGE_SIZE,
      nextPageToken,
    });
    for (const issue of page.issues ?? []) {
      if (issue.key) {
        issues.push({
          key: issue.key,
          fields: (issue.fields ?? {}) as IssueFields,
        });
      }
    }
    nextPageToken = page.isLast ? undefined : (page.nextPageToken ?? undefined);
  } while (nextPageToken);

  const perIssue = await mapLimit(
    issues,
    CONCURRENCY,
    async ({ key, fields }) => {
      const parentType = fields.parent?.fields?.issuetype;
      const epic =
        fields.parent?.key &&
        (parentType?.hierarchyLevel === 1 || parentType?.name === 'Epic')
          ? {
              key: fields.parent.key,
              summary: fields.parent.fields?.summary ?? '',
            }
          : null;

      const rows: WorklogRow[] = [];
      for (let startAt = 0; ; startAt += PAGE_SIZE) {
        const page = await client.issueWorklogs.getIssueWorklog({
          issueIdOrKey: key,
          startedAfter: from - 1,
          startedBefore: to,
          startAt,
          maxResults: PAGE_SIZE,
        });
        const worklogs = (page.worklogs ?? []) as WorklogDto[];
        for (const worklog of worklogs) {
          const started = worklog.started
            ? new Date(worklog.started).getTime()
            : NaN;
          if (
            !worklog.id ||
            worklog.author?.accountId !== accountId ||
            Number.isNaN(started) ||
            started < from ||
            started >= to
          ) {
            continue;
          }
          rows.push({
            id: worklog.id,
            week,
            issue_key: key,
            issue_summary: fields.summary ?? '',
            epic_key: epic?.key ?? null,
            epic_summary: epic?.summary ?? null,
            started_at: started,
            seconds: worklog.timeSpentSeconds ?? 0,
            comment: adfText(worklog.comment) || null,
            raw: JSON.stringify(worklog),
          });
        }
        if (
          worklogs.length < PAGE_SIZE ||
          startAt + PAGE_SIZE >= (page.total ?? 0)
        )
          break;
      }
      return rows;
    },
  );

  return perIssue.flat().sort((a, b) => a.started_at - b.started_at);
}
