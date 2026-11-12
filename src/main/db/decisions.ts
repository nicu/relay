// An epic's decision record (docs/plans/decision-record.md), in relay.db:
// written by main only, read by main and the read worker.

import type { Person } from '../../shared/data/models';
import type { Decision, DecisionSource } from '../../shared/decisions';
import { rowsOf, type Database } from './database';

export interface DecisionRepository {
  /** An epic's decisions, newest first (by when decided, then recorded). */
  ofEpic(epicKey: string): Decision[];
  get(id: string): Decision | null;
  /**
   * Decisions whose text holds any of `needles` (lower case), newest first,
   * at most `limit`: the Search page's Docs and decisions (`searchDocs`).
   */
  holding(needles: readonly string[], limit: number): Decision[];
  /** Adds a decision, or writes one back as it was (edit, undo, redo). */
  put(decision: Decision): void;
  remove(id: string): void;
}

interface Row {
  id: string;
  epic_key: string;
  text: string;
  decided_at: number;
  decided_by: string | null;
  source_kind: string | null;
  source_issue: string | null;
  source_comment: string | null;
  created_at: number;
}

const personOf = (text: string | null): Person | null => {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Partial<Person>;
    if (typeof value.id !== 'string' || typeof value.name !== 'string')
      return null;
    return {
      id: value.id,
      name: value.name,
      ...(typeof value.avatarUrl === 'string'
        ? { avatarUrl: value.avatarUrl }
        : {}),
    };
  } catch {
    return null;
  }
};

const sourceOf = (row: Row): DecisionSource | null => {
  if (!row.source_issue) return null;
  if (row.source_kind === 'comment' && row.source_comment) {
    return {
      kind: 'comment',
      issueKey: row.source_issue,
      commentId: row.source_comment,
    };
  }
  return { kind: 'issue', issueKey: row.source_issue };
};

const fromRow = (row: Row): Decision => ({
  id: row.id,
  epicKey: row.epic_key,
  text: row.text,
  decidedAt: row.decided_at,
  decidedBy: personOf(row.decided_by),
  source: sourceOf(row),
  createdAt: row.created_at,
});

export function createDecisionRepository(db: Database): DecisionRepository {
  const selectOfEpic = db.prepare(
    `SELECT * FROM decisions WHERE epic_key = ?
      ORDER BY decided_at DESC, created_at DESC, id`,
  );
  const selectOne = db.prepare(`SELECT * FROM decisions WHERE id = ?`);
  const upsert = db.prepare(
    `INSERT INTO decisions (id, epic_key, text, decided_at, decided_by,
       source_kind, source_issue, source_comment, created_at)
     VALUES (:id, :epic_key, :text, :decided_at, :decided_by,
       :source_kind, :source_issue, :source_comment, :created_at)
     ON CONFLICT (id) DO UPDATE SET epic_key = excluded.epic_key,
       text = excluded.text, decided_at = excluded.decided_at,
       decided_by = excluded.decided_by, source_kind = excluded.source_kind,
       source_issue = excluded.source_issue,
       source_comment = excluded.source_comment,
       created_at = excluded.created_at`,
  );
  const deleteOne = db.prepare(`DELETE FROM decisions WHERE id = ?`);

  return {
    ofEpic(epicKey) {
      return rowsOf<Row>(selectOfEpic.all(epicKey)).map(fromRow);
    },
    get(id) {
      const row = selectOne.get(id) as Row | undefined;
      return row ? fromRow(row) : null;
    },
    holding(needles, limit) {
      if (needles.length === 0) return [];
      const any = needles.map(() => 'instr(lower(text), ?) > 0').join(' OR ');
      return rowsOf<Row>(
        db
          .prepare(
            `SELECT * FROM decisions WHERE ${any}
              ORDER BY decided_at DESC, created_at DESC, id LIMIT ?`,
          )
          .all(...needles, limit),
      ).map(fromRow);
    },
    put(decision) {
      const { source } = decision;
      upsert.run({
        id: decision.id,
        epic_key: decision.epicKey,
        text: decision.text,
        decided_at: decision.decidedAt,
        decided_by: decision.decidedBy
          ? JSON.stringify(decision.decidedBy)
          : null,
        source_kind: source?.kind ?? null,
        source_issue: source?.issueKey ?? null,
        source_comment: source?.kind === 'comment' ? source.commentId : null,
        created_at: decision.createdAt,
      });
    },
    remove(id) {
      deleteOne.run(id);
    },
  };
}
