// What Triage's suggestions read from relay.db
// (docs/plans/triage-suggestions.md): stored issues as records, the issue
// search over summaries, who has been seen on a project's issues; and the
// one table they write, dismissed suggestions.
// Main writes; main and the read worker read.

import type {
  DuplicateRecord,
  IssueText,
  Neighbour,
} from '../../shared/triage/duplicates';
import type { Person, StatusCategory } from '../../shared/data/models';
import type {
  TriageDismissal,
  TriageKind,
  TriageRecord,
} from '../../shared/triage/suggest';
import { isTriageKind } from '../../shared/triage/suggest';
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
  /** An issue's summary and description as the search index holds them. */
  issueText(key: string): IssueText | null;
  /**
   * Stored issues of any project whose summary or description holds any of
   * `words` (FTS5, stemmed), best first by BM25F (summary 2, description
   * 1), with their text and records (docs/plans/duplicates.md): duplicates
   * are often filed in another project.
   */
  neighbours(words: readonly string[], limit: number): Neighbour[];
  /** These issues with their text and records, as neighbours (meaning found them). */
  texts(keys: readonly string[]): Neighbour[];
  /** Changes whenever the database is written: what a cache keys on. */
  version(): number;
  /** Everyone seen as an assignee of the project's stored issues. */
  assignees(projectKey: string): Person[];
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
  issue_type: string;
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
export function recordOf(row: IssueRecordRow): DuplicateRecord {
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
    type: row.issue_type,
    versions: [
      ...new Set([...names(fields.fixVersions), ...names(fields.versions)]),
    ],
    labels: (Array.isArray(fields.labels) ? fields.labels : []).filter(
      (label): label is string => typeof label === 'string',
    ),
  };
}

const RECORD_COLUMNS = `key, project_key, summary, status_name,
  status_category, issue_type, epic_key, created_at, updated_at, raw`;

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
  const selectText = db.prepare(
    `SELECT summary, description FROM issue_search
      WHERE rowid = (SELECT CAST(id AS INTEGER) FROM issues WHERE key = ?)`,
  );
  // BM25F: the summary weighs twice the description; comments not at all.
  const selectNeighbours = db.prepare(
    `SELECT i.key, i.project_key, i.summary, i.status_name, i.status_category,
            i.issue_type, i.epic_key, i.created_at, i.updated_at, i.raw,
            s.summary AS text_summary, s.description AS description,
            bm25(issue_search, 0.0, 2.0, 1.0, 0.0) AS score
       FROM issue_search s JOIN issues i ON i.key = s.key
      WHERE issue_search MATCH ?
      ORDER BY score LIMIT ?`,
  );
  const selectTexts = db.prepare(
    `SELECT i.key, i.project_key, i.summary, i.status_name, i.status_category,
            i.issue_type, i.epic_key, i.created_at, i.updated_at, i.raw,
            s.summary AS text_summary, s.description AS description
       FROM issues i JOIN issue_search s ON s.rowid = CAST(i.id AS INTEGER)
      WHERE i.key IN (SELECT value FROM json_each(?))`,
  );
  const selectVersion = db.prepare('PRAGMA data_version');
  const selectAssignees = db.prepare(
    `SELECT p.assignee_id AS id, MAX(p.assignee_name) AS name,
            MAX(p.assignee_avatar) AS avatar
       FROM issue_people p JOIN issues i ON i.key = p.key
      WHERE i.project_key = ? AND p.assignee_id IS NOT NULL
      GROUP BY p.assignee_id`,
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
    issueText(key) {
      const row = selectText.get(key) as
        | { summary: string; description: string }
        | undefined;
      return row
        ? { summary: row.summary, description: row.description }
        : null;
    },
    neighbours(words, limit) {
      if (words.length === 0) return [];
      const match = `{summary description} : (${words.map(phrase).join(' OR ')})`;
      let rows: (IssueRecordRow & {
        text_summary: string;
        description: string;
        score: number;
      })[];
      try {
        rows = rowsOf(selectNeighbours.all(match, limit));
      } catch {
        // A word FTS can't read finds nothing rather than failing the read.
        return [];
      }
      return rows.map((row) => ({
        issue: recordOf(row),
        text: { summary: row.text_summary, description: row.description },
        score: row.score,
      }));
    },
    texts(keys) {
      if (keys.length === 0) return [];
      return rowsOf<
        IssueRecordRow & { text_summary: string; description: string }
      >(selectTexts.all(JSON.stringify(keys))).map((row) => ({
        issue: recordOf(row),
        text: { summary: row.text_summary, description: row.description },
        score: 0,
      }));
    },
    version() {
      return (selectVersion.get() as { data_version: number }).data_version;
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
  };
}
