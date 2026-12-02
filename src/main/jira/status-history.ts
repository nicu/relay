// Issues' changelogs whole, `POST /changelog/bulkfetch`, 1000 issues a call:
// the epic burn-up's status line (status only), and the changelogs a search
// cut short (`fetchChangelogs`).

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

/** One change as the bulk changelog gives it. */
export interface ChangeHistoryDto {
  id?: string;
  author?: {
    accountId?: string;
    displayName?: string;
    avatarUrls?: Record<string, string>;
  };
  created?: unknown;
  items?: {
    field?: string;
    fieldId?: string;
    from?: string | null;
    fromString?: string | null;
    to?: string | null;
    toString?: string | null;
  }[];
}

type ChangeItem = NonNullable<ChangeHistoryDto['items']>[number];

/** Its own text, or none: never what an object inherits under the name. */
const own = (item: object, name: string): string | null => {
  const value = Object.hasOwn(item, name)
    ? (item as Record<string, unknown>)[name]
    : undefined;
  return typeof value === 'string' ? value : null;
};

/**
 * An item as the search's changelog has it. The bulk one leaves out a
 * field with no value, and an item without its own `toString` would read
 * `Object.prototype.toString`, a function, where its text is.
 */
const ownItem = (item: ChangeItem): ChangeItem => ({
  ...(own(item, 'field') !== null ? { field: own(item, 'field')! } : {}),
  ...(own(item, 'fieldId') !== null ? { fieldId: own(item, 'fieldId')! } : {}),
  from: own(item, 'from'),
  fromString: own(item, 'fromString'),
  to: own(item, 'to'),
  toString: own(item, 'toString'),
});

interface ChangelogDto {
  issueId?: string;
  changeHistories?: ChangeHistoryDto[];
}

/**
 * These issues' whole changelogs, by issue id (as Jira answers), only the
 * changes to `fieldIds` when given. An issue with none has no entry.
 */
export async function fetchChangelogs(
  client: JiraClient,
  ids: readonly string[],
  fieldIds?: string[],
): Promise<Map<string, ChangeHistoryDto[]>> {
  const found = new Map<string, ChangeHistoryDto[]>();
  for (let start = 0; start < ids.length; start += CHANGELOG_BATCH) {
    const batch = ids.slice(start, start + CHANGELOG_BATCH);
    let nextPageToken: string | undefined;
    do {
      const page = (await client.issues.getBulkChangelogs({
        issueIdsOrKeys: [...batch],
        ...(fieldIds ? { fieldIds } : {}),
        maxResults: PAGE_SIZE,
        nextPageToken,
      })) as { issueChangeLogs?: ChangelogDto[]; nextPageToken?: string };
      for (const log of page.issueChangeLogs ?? []) {
        if (!log.issueId) continue;
        found.set(log.issueId, [
          ...(found.get(log.issueId) ?? []),
          ...(log.changeHistories ?? []).map((history) => ({
            ...history,
            items: (history.items ?? []).map(ownItem),
          })),
        ]);
      }
      nextPageToken = page.nextPageToken || undefined;
    } while (nextPageToken);
  }
  return found;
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
  const logs = await fetchChangelogs(
    client,
    issues.map((issue) => issue.id),
    ['status'],
  );
  for (const [id, histories] of logs) {
    const key = keyOf.get(id);
    if (!key) continue;
    const moves = found.get(key) ?? [];
    for (const history of histories) {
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
  for (const moves of found.values()) moves.sort((a, b) => a.at - b.at);
  return found;
}
