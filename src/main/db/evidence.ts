// Evidence the user turned down (docs/plans/product-knowledge.md › 10), in
// relay.db: a possible regression marked Not related. Written by main only,
// read by main and product knowledge's query process.

import { rowsOf, type Database } from './database';

/** What a dismissal is of: a possible regression, for now. */
export type DismissalKind = 'regression';

export interface Dismissal {
  kind: DismissalKind;
  /** The issue it was shown on. */
  issueKey: string;
  /** The issue it named. */
  otherKey: string;
  dismissedAt: number;
}

export interface EvidenceRepository {
  /** The issues dismissed as `kind` on `issueKey`. */
  dismissed(kind: DismissalKind, issueKey: string): Set<string>;
  get(
    kind: DismissalKind,
    issueKey: string,
    otherKey: string,
  ): Dismissal | null;
  /** Adds a dismissal, or puts one back as it was (undo, redo). */
  put(dismissal: Dismissal): void;
  remove(kind: DismissalKind, issueKey: string, otherKey: string): void;
}

interface Row {
  kind: string;
  issue_key: string;
  other_key: string;
  dismissed_at: number;
}

export function createEvidenceRepository(db: Database): EvidenceRepository {
  const selectOf = db.prepare(
    `SELECT other_key FROM evidence_dismissals WHERE kind = ? AND issue_key = ?`,
  );
  const selectOne = db.prepare(
    `SELECT * FROM evidence_dismissals
      WHERE kind = ? AND issue_key = ? AND other_key = ?`,
  );
  const upsert = db.prepare(
    `INSERT INTO evidence_dismissals (kind, issue_key, other_key, dismissed_at)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (kind, issue_key, other_key)
       DO UPDATE SET dismissed_at = excluded.dismissed_at`,
  );
  const deleteOne = db.prepare(
    `DELETE FROM evidence_dismissals
      WHERE kind = ? AND issue_key = ? AND other_key = ?`,
  );
  return {
    dismissed(kind, issueKey) {
      return new Set(
        rowsOf<Pick<Row, 'other_key'>>(selectOf.all(kind, issueKey)).map(
          (row) => row.other_key,
        ),
      );
    },
    get(kind, issueKey, otherKey) {
      const row = selectOne.get(kind, issueKey, otherKey) as Row | undefined;
      return row
        ? {
            kind,
            issueKey: row.issue_key,
            otherKey: row.other_key,
            dismissedAt: row.dismissed_at,
          }
        : null;
    },
    put({ kind, issueKey, otherKey, dismissedAt }) {
      upsert.run(kind, issueKey, otherKey, dismissedAt);
    },
    remove(kind, issueKey, otherKey) {
      deleteOne.run(kind, issueKey, otherKey);
    },
  };
}

/**
 * What evidence reads beside product knowledge's log, from relay.db: when
 * stored issues were created, and the regressions marked Not related.
 */
export function createEvidenceFacts(db: Database) {
  const dismissals = createEvidenceRepository(db);
  const selectCreated = db.prepare(
    `SELECT i.key, i.created_at FROM json_each(?) v
       JOIN issues i ON i.key = v.value`,
  );
  return {
    createdAt(keys: string[]) {
      if (keys.length === 0) return new Map<string, number>();
      return new Map(
        rowsOf<{ key: string; created_at: number }>(
          selectCreated.all(JSON.stringify([...new Set(keys)])),
        ).map((row) => [row.key, row.created_at]),
      );
    },
    dismissed: (key: string) => dismissals.dismissed('regression', key),
  };
}
