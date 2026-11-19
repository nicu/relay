// Issues' status changes from Jira's changelogs, for the epic burn-up's
// status line: `POST /changelog/bulkfetch`, status only, 1000 issues a call.

import type { StatusMove } from '../../shared/data/queries';
import type { JiraClient } from './client';

/** `POST /changelog/bulkfetch` takes at most this many issues. */
export const CHANGELOG_BATCH = 1000;
/** Changes per page, at most. */
const PAGE_SIZE = 10_000;

/** Its time, as Jira's schema coerces it or as it came (unchecked). */
const timeOf = (value: unknown) =>
  value instanceof Date
    ? value.getTime()
    : typeof value === 'string' || typeof value === 'number'
      ? new Date(value).getTime()
      : NaN;

interface ChangelogDto {
  issueId?: string;
  changeHistories?: {
    created?: unknown;
    items?: {
      field?: string;
      fieldId?: string;
      from?: string | null;
      fromString?: string | null;
      to?: string | null;
      toString?: string | null;
    }[];
  }[];
}

/**
 * These issues' status changes, oldest first, by key: every issue asked
 * for has an entry (empty when it never moved). Jira answers by issue id.
 */
export async function fetchStatusHistory(
  client: JiraClient,
  issues: readonly { key: string; id: string }[],
): Promise<Map<string, StatusMove[]>> {
  const found = new Map<string, StatusMove[]>(
    issues.map((issue) => [issue.key, []]),
  );
  const keyOf = new Map(issues.map((issue) => [issue.id, issue.key]));
  for (let start = 0; start < issues.length; start += CHANGELOG_BATCH) {
    const batch = issues.slice(start, start + CHANGELOG_BATCH);
    let nextPageToken: string | undefined;
    do {
      const page = (await client.issues.getBulkChangelogs({
        issueIdsOrKeys: batch.map((issue) => issue.id),
        fieldIds: ['status'],
        maxResults: PAGE_SIZE,
        nextPageToken,
      })) as { issueChangeLogs?: ChangelogDto[]; nextPageToken?: string };
      for (const log of page.issueChangeLogs ?? []) {
        const key = log.issueId ? keyOf.get(log.issueId) : undefined;
        if (!key) continue;
        const moves = found.get(key) ?? [];
        for (const history of log.changeHistories ?? []) {
          const at = timeOf(history.created);
          if (!Number.isFinite(at)) continue;
          for (const item of history.items ?? []) {
            if ((item.fieldId ?? item.field) !== 'status' || !item.to) continue;
            moves.push({
              at,
              ...(item.from ? { fromId: item.from } : {}),
              ...(item.fromString ? { from: item.fromString } : {}),
              toId: item.to,
              to: item.toString ?? item.to,
            });
          }
        }
        found.set(key, moves);
      }
      nextPageToken = page.nextPageToken || undefined;
    } while (nextPageToken);
  }
  for (const moves of found.values()) moves.sort((a, b) => a.at - b.at);
  return found;
}
