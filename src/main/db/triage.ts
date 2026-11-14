// What Triage's suggestions and Inbox's Quiet reviewer read from relay.db
// (docs/plans/triage-suggestions.md): stored issues as records, the issue
// search over summaries, who has been seen on a project's issues, people's
// last Jira activity; and the one table they write, dismissed suggestions.
// Main writes; main and the read worker read.

import type { Person, StatusCategory } from '../../shared/data/models';
import type {
  TriageDismissal,
  TriageKind,
  TriageRecord,
} from '../../shared/triage/suggest';
import { isTriageKind } from '../../shared/triage/suggest';
import type { PersonActivity } from '../../shared/waiting';
import { rowsOf, type Database } from './database';

export interface TriageRepository {
  /** The dismissed suggestions of these issues (every issue's when none named). */
  dismissed(keys?: readonly string[]): (TriageDismissal & { label: string })[];
  dismiss(one: TriageDismissal & { label: string }, at: number): void;
  undismiss(one: TriageDismissal): void;
  clear(): void;
  /** Stored issues as suggestions read them, by key. */
  records(keys: readonly string[]): Map<string, TriageRecord>;
  /** A project's stored issues created since `since`. */
  projectRecords(projectKey: string, since: number): TriageRecord[];
  /**
   * Issues whose summary holds any of `words` (FTS, stemmed), best first by
   * BM25 over the summary, with their scores (lower is better).
   */
  summaryMatches(
    words: readonly string[],
    limit: number,
  ): { key: string; score: number }[];
  /** Everyone seen as an assignee of the project's stored issues. */
  assignees(projectKey: string): Person[];
  /** Each person's last comment, transition and edit in the stored record. */
  lastActivity(ids: readonly string[]): Map<string, PersonActivity>;
  /** The stored open epics of these projects. */
  openEpics(projects: readonly string[]): { key: string; summary: string }[];
  /** The keys of the issues each of these links in Jira (any link type). */
  links(keys: readonly string[]): Map<string, string[]>;
  /** The keys each issue's text names, and the issues whose text names it. */
  mentions(keys: readonly string[]): {
    names: Map<string, string[]>;
    namedBy: Map<string, string[]>;
  };
}

interface IssueRecordRow {
  key: string;
  project_key: string;
  summary: string;
  status_name: string;
  status_category: StatusCategory;
  epic_key: string | null;
  created_at: number;
  updated_at: number;
  raw: string;
}

type Fields = Record<string, unknown>;
const isObject = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const personOf = (value: unknown): Person | undefined => {
  if (!isObject(value) || typeof value.accountId !== 'string') return undefined;
  const avatars = isObject(value.avatarUrls) ? value.avatarUrls : {};
  const avatar = avatars['48x48'];
  return {
    id: value.accountId,
    name:
      typeof value.displayName === 'string'
        ? value.displayName
        : value.accountId,
    ...(typeof avatar === 'string' ? { avatarUrl: avatar } : {}),
  };
};

const names = (value: unknown) =>
  (Array.isArray(value) ? value : []).flatMap((item) =>
    isObject(item) && typeof item.name === 'string' ? [item.name] : [],
  );

/** A stored row as a record: its columns, and what its payload adds. */
export function recordOf(row: IssueRecordRow): TriageRecord {
  let fields: Fields = {};
  try {
    const raw = JSON.parse(row.raw) as unknown;
    if (isObject(raw) && isObject(raw.fields)) fields = raw.fields;
  } catch {
    // A payload that isn't JSON names nobody.
  }
  const reporter = personOf(fields.reporter);
  const assignee = personOf(fields.assignee);
  const resolved =
    typeof fields.resolutiondate === 'string'
      ? Date.parse(fields.resolutiondate)
      : NaN;
  const done = row.status_category === 'done';
  return {
    key: row.key,
    projectKey: row.project_key,
    summary: row.summary,
    status: { name: row.status_name, category: row.status_category },
    ...(done
      ? { doneAt: Number.isFinite(resolved) ? resolved : row.updated_at }
      : {}),
    createdAt: row.created_at,
    ...(reporter ? { reporter } : {}),
    ...(assignee ? { assignee } : {}),
    ...(row.epic_key ? { epicKey: row.epic_key } : {}),
    components: names(fields.components),
    labels: (Array.isArray(fields.labels) ? fields.labels : []).filter(
      (label): label is string => typeof label === 'string',
    ),
  };
}

const RECORD_COLUMNS = `key, project_key, summary, status_name,
  status_category, epic_key, created_at, updated_at, raw`;

/** One FTS5 phrase per word: plain text, never syntax. */
const phrase = (word: string) => `"${word.replace(/"/g, '""')}"`;

export function createTriageRepository(db: Database): TriageRepository {
  const selectDismissed = db.prepare(
    `SELECT issue_key, kind, value, label FROM triage_dismissed
      WHERE :all OR issue_key IN (SELECT value FROM json_each(:keys))
      ORDER BY at`,
  );
  const insertDismissed = db.prepare(
    `INSERT OR REPLACE INTO triage_dismissed (issue_key, kind, value, label, at)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const deleteDismissed = db.prepare(
    `DELETE FROM triage_dismissed WHERE issue_key = ? AND kind = ? AND value = ?`,
  );
  const selectRecords = db.prepare(
    `SELECT ${RECORD_COLUMNS} FROM issues
      WHERE key IN (SELECT value FROM json_each(?))`,
  );
  const selectProject = db.prepare(
    `SELECT ${RECORD_COLUMNS} FROM issues
      WHERE project_key = ? AND created_at >= ?`,
  );
  const selectMatches = db.prepare(
    `SELECT s.key AS key, bm25(issue_search, 0.0, 1.0, 0.0, 0.0) AS score
       FROM issue_search s
      WHERE issue_search MATCH ?
      ORDER BY score LIMIT ?`,
  );
  const selectAssignees = db.prepare(
    `SELECT p.assignee_id AS id, MAX(p.assignee_name) AS name,
            MAX(p.assignee_avatar) AS avatar
       FROM issue_people p JOIN issues i ON i.key = p.key
      WHERE i.project_key = ? AND p.assignee_id IS NOT NULL
      GROUP BY p.assignee_id`,
  );
  const selectEvents = db.prepare(
    `SELECT actor_id AS id, type, MAX(at) AS at FROM (
       SELECT actor_id, type, at FROM inbox_events
       UNION ALL
       SELECT actor_id, type, at FROM activity_events
     )
     WHERE actor_id IN (SELECT value FROM json_each(?))
     GROUP BY actor_id, type`,
  );
  const selectComments = db.prepare(
    `SELECT author_id AS id, MAX(created_at) AS at FROM issue_comments
      WHERE author_id IN (SELECT value FROM json_each(?))
      GROUP BY author_id`,
  );

  const selectLinks = db.prepare(
    `SELECT i.key AS key,
            coalesce(json_extract(l.value, '$.outwardIssue.key'),
                     json_extract(l.value, '$.inwardIssue.key')) AS other
       FROM issues i, json_each(i.raw, '$.fields.issuelinks') l
      WHERE i.key IN (SELECT value FROM json_each(?)) AND json_valid(i.raw)`,
  );
  const selectMentions = db.prepare(
    `SELECT DISTINCT key, source_key FROM issue_mentions
      WHERE key IN (SELECT value FROM json_each(:keys))
         OR source_key IN (SELECT value FROM json_each(:keys))`,
  );
  const grouped = (pairs: [string, string][]) => {
    const map = new Map<string, string[]>();
    for (const [key, other] of pairs) {
      if (!other || other === key) continue;
      const list = map.get(key) ?? [];
      if (!list.includes(other)) list.push(other);
      map.set(key, list);
    }
    return map;
  };

  const selectOpenEpics = db.prepare(
    `SELECT key, summary FROM issues
      WHERE issue_type = 'Epic' AND status_category <> 'done'
        AND project_key IN (SELECT value FROM json_each(?))
      ORDER BY summary COLLATE NOCASE`,
  );

  return {
    openEpics(projects) {
      if (projects.length === 0) return [];
      return rowsOf<{ key: string; summary: string }>(
        selectOpenEpics.all(JSON.stringify([...projects])),
      );
    },
    links(keys) {
      if (keys.length === 0) return new Map();
      return grouped(
        rowsOf<{ key: string; other: string | null }>(
          selectLinks.all(JSON.stringify([...new Set(keys)])),
        ).map((row) => [row.key, row.other ?? '']),
      );
    },
    mentions(keys) {
      const asked = new Set(keys);
      const rows = keys.length
        ? rowsOf<{ key: string; source_key: string }>(
            selectMentions.all({ keys: JSON.stringify([...asked]) }),
          )
        : [];
      return {
        names: grouped(
          rows
            .filter((row) => asked.has(row.source_key))
            .map((row) => [row.source_key, row.key]),
        ),
        namedBy: grouped(
          rows
            .filter((row) => asked.has(row.key))
            .map((row) => [row.key, row.source_key]),
        ),
      };
    },
    dismissed(keys) {
      return rowsOf<{
        issue_key: string;
        kind: string;
        value: string;
        label: string;
      }>(
        selectDismissed.all({
          all: keys ? 0 : 1,
          keys: JSON.stringify(keys ?? []),
        }),
      ).flatMap((row) =>
        isTriageKind(row.kind)
          ? [
              {
                key: row.issue_key,
                kind: row.kind as TriageKind,
                value: row.value,
                label: row.label,
              },
            ]
          : [],
      );
    },
    dismiss(one, at) {
      insertDismissed.run(one.key, one.kind, one.value, one.label, at);
    },
    undismiss(one) {
      deleteDismissed.run(one.key, one.kind, one.value);
    },
    clear() {
      db.exec('DELETE FROM triage_dismissed');
    },
    records(keys) {
      if (keys.length === 0) return new Map();
      return new Map(
        rowsOf<IssueRecordRow>(
          selectRecords.all(JSON.stringify([...new Set(keys)])),
        ).map((row) => [row.key, recordOf(row)]),
      );
    },
    projectRecords(projectKey, since) {
      return rowsOf<IssueRecordRow>(selectProject.all(projectKey, since)).map(
        recordOf,
      );
    },
    summaryMatches(words, limit) {
      if (words.length === 0) return [];
      const match = `summary : (${words.map(phrase).join(' OR ')})`;
      try {
        return rowsOf<{ key: string; score: number }>(
          selectMatches.all(match, limit),
        );
      } catch {
        // A word FTS can't read finds nothing rather than failing the read.
        return [];
      }
    },
    assignees(projectKey) {
      return rowsOf<{ id: string; name: string | null; avatar: string | null }>(
        selectAssignees.all(projectKey),
      ).map((row) => ({
        id: row.id,
        name: row.name ?? row.id,
        ...(row.avatar ? { avatarUrl: row.avatar } : {}),
      }));
    },
    lastActivity(ids) {
      const found = new Map<string, PersonActivity>();
      if (ids.length === 0) return found;
      const of = (id: string) => {
        const one = found.get(id) ?? {};
        found.set(id, one);
        return one;
      };
      const json = JSON.stringify([...new Set(ids)]);
      for (const row of rowsOf<{ id: string; type: string; at: number }>(
        selectEvents.all(json),
      )) {
        const one = of(row.id);
        // A comment or mention is a comment; a status move a transition;
        // anything else they changed is an edit.
        const kind =
          row.type === 'comment' || row.type === 'mention'
            ? 'comment'
            : row.type === 'status'
              ? 'transition'
              : 'edit';
        one[kind] = Math.max(one[kind] ?? 0, row.at);
      }
      for (const row of rowsOf<{ id: string; at: number }>(
        selectComments.all(json),
      )) {
        const one = of(row.id);
        one.comment = Math.max(one.comment ?? 0, row.at);
      }
      return found;
    },
  };
}
