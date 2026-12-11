// My work, Triage and Epics between full passes (docs/data-layer.md ›
// Changed, and the full pass): one search of what changed, shared by those
// due together, and each list kept from it as a read of it would be.

import { isApiError } from 'jira.js';
import type { IssueListView } from '../../shared/data/queries';
import {
  inListOrder,
  isKept,
  isListed,
  type KeptList,
  type ListScope,
} from '../../shared/list-membership';
import { transaction } from '../db/database';
import type { IssueRow } from '../db/issues';
import { fetchChangedIssues, type JiraClient } from '../jira';
import { errorMessage } from '../../shared/errors';
import { errorRefs } from '../errors/log';
import type { TopicDeps } from './deps';
import { copySources, withCurrentCopies } from './issue-copies';
import { DAY } from './read-cache';

/** How long the lists due together gather before their search goes (ms). */
const GATHER_MS = 30;
const REFUSED = 'refused:changedSearch';

interface Waiting {
  since: number;
  resolve: (rows: IssueRow[] | null) => void;
  reject: (error: unknown) => void;
}

const fieldsOf = (raw: unknown) =>
  (raw as { fields?: Record<string, unknown> } | null)?.fields ?? {};

export function createListChanges({
  cache,
  db,
  issues,
  site,
  stores,
  errors,
}: Pick<TopicDeps, 'cache' | 'db' | 'issues' | 'site' | 'stores' | 'errors'>) {
  let gathering: Waiting[] | null = null;

  const search = async (client: JiraClient, waiting: Waiting[]) => {
    try {
      const rows = await fetchChangedIssues(
        client,
        stores.get('jira.projects'),
        Math.min(...waiting.map((one) => one.since)),
        site.extraIssueFields(),
      );
      for (const one of waiting) one.resolve(rows);
    } catch (error) {
      if (!isApiError(error) || error.status !== 400) {
        for (const one of waiting) one.reject(error);
        return;
      }
      // Refused as a query: each list is read whole, as before it.
      cache.mark(REFUSED);
      errors.record({
        source: 'sync',
        command: 'changed issues',
        message: `Jira refused the search of what changed, so lists are read whole for a day: ${errorMessage(error)}`,
        ref: errorRefs.refused('changed issues'),
      });
      for (const one of waiting) one.resolve(null);
    }
  };

  /**
   * What changed since `since`, for whoever's due with it. Null: not to be
   * had (refused, or too much changed), so the list is read whole.
   */
  const changedSince = (client: JiraClient, since: number) => {
    if (cache.holds(REFUSED, DAY)) return Promise.resolve(null);
    return new Promise<IssueRow[] | null>((resolve, reject) => {
      if (!gathering) {
        const batch: Waiting[] = [];
        gathering = batch;
        setTimeout(() => {
          gathering = null;
          void search(client, batch);
        }, GATHER_MS);
      }
      gathering.push({ since, resolve, reject });
    });
  };

  /**
   * Keeps `list` from what changed, and the copies of it inside the list's
   * issues and `alsoCopiedIn`'s. True when anything was written.
   */
  const keep = (
    list: KeptList,
    read: readonly IssueRow[],
    scope: ListScope,
    alsoCopiedIn: IssueListView[] = [],
  ): boolean => {
    const refreshed = new Map<string, IssueRow>();
    for (const found of read) {
      const stored = issues.row(found.key);
      // Only a later update: at the same one, what's stored may be richer
      // (a read of the issue alone); a later one stored (read on its own
      // since, or by a search that had caught up) stands.
      if (stored && found.updated_at > stored.updated_at)
        refreshed.set(found.key, found);
    }

    return transaction(db, () => {
      // Jira's later copies first: the changes still waiting for Jira go back
      // over them (the outbox's `reapply`), so membership is decided on the
      // stored row, as the app shows it (an assign waiting joins My work as
      // its push will), and on Jira's only for an issue not stored.
      if (refreshed.size > 0) issues.refreshRows([...refreshed.values()]);
      const changed = new Map<string, { row: IssueRow; fields: object }>();
      for (const found of read) {
        const row = issues.row(found.key) ?? found;
        changed.set(found.id, { row, fields: fieldsOf(JSON.parse(row.raw)) });
      }

      const before = issues.list(list);
      const members = before
        .filter(
          (issue) =>
            !changed.has(issue.id) &&
            // Nothing changes as done work gets older.
            (list !== 'assigned' ||
              isKept(
                {
                  done: issue.status.category === 'done',
                  updatedAt: issue.updatedAt,
                },
                scope,
              )),
        )
        .map(({ key, createdAt, updatedAt }) => ({
          key,
          createdAt,
          updatedAt,
        }));
      const joined = new Map<string, IssueRow>();
      for (const { row, fields } of changed.values()) {
        const type = (fields as { issuetype?: { id?: string } }).issuetype;
        const listed = isListed(
          list,
          {
            projectKey: row.project_key,
            assigneeId: row.assignee_id,
            hasParent: !!(row.parent_key ?? row.epic_key),
            type: { id: type?.id, name: row.issue_type },
            done: row.status_category === 'done',
            updatedAt: row.updated_at,
          },
          scope,
        );
        if (!listed) continue;
        joined.set(row.key, row);
        members.push({
          key: row.key,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        });
      }
      const keys = inListOrder(list, members).map((member) => member.key);

      const copies: IssueRow[] = [];
      if (changed.size > 0) {
        const sources = copySources(
          [...changed.values()].map(({ row, fields }) => ({
            id: row.id,
            key: row.key,
            fields: fields as Record<string, unknown>,
          })),
        );
        for (const { issue, raw } of issues.listsWithRaw([
          list,
          ...alsoCopiedIn,
        ])) {
          // Just written: its copies came with it.
          if (refreshed.has(issue.key)) continue;
          const next = withCurrentCopies(
            () => issues.row(issue.key),
            raw,
            sources,
          );
          if (next) copies.push(next);
        }
      }

      const moved =
        keys.length !== before.length ||
        keys.some((key, at) => key !== before[at].key);
      const added = moved
        ? keys.flatMap((key) => {
            const row = joined.get(key);
            return row && !issues.has(key) ? [row] : [];
          })
        : [];
      if (!moved && refreshed.size === 0 && copies.length === 0) return false;
      if (copies.length > 0) issues.refreshRows(copies);
      if (moved) issues.patch(list, { rows: added, keys });
      // My work is part of the involved set, whichever list syncs first.
      if (list === 'assigned') {
        const mine = keys.flatMap((key) => {
          const row = joined.get(key);
          return row ? (issues.row(key) ?? row) : [];
        });
        if (mine.length > 0) issues.addToList('involved', mine);
      }
      return true;
    });
  };

  return { changedSince, keep };
}
