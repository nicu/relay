// Change sets waiting for review, and those decided (kept a while so an
// MCP client can still ask how one went). docs/plans/change-sets.md.

import type {
  ChangeSet,
  ChangeSetOutcome,
  ChangeSetSource,
  ChangeSetStatus,
  RejectedOp,
} from '../../shared/change-sets/model';
import { storedOps } from '../../shared/change-sets/normalize';
import { redactErrorText } from '../../shared/errors';
import { rowsOf, type Database } from './database';

/** Decided change sets are kept this long. */
const KEEP_DECIDED = 14 * 24 * 60 * 60 * 1000;

export interface ChangeSetRepository {
  create(set: ChangeSet): void;
  get(id: string): ChangeSet | null;
  /** Those waiting for review, oldest first. */
  pending(): ChangeSet[];
  /** Marks a pending set decided; false when it wasn't pending. */
  decide(
    id: string,
    status: Exclude<ChangeSetStatus, 'pending'>,
    at: number,
    outcome?: ChangeSetOutcome,
  ): boolean;
  /** Writes a set back as it was (an undo). */
  restore(set: ChangeSet): void;
}

interface Row {
  id: string;
  source: string;
  source_text: string | null;
  ops: string;
  rejected: string;
  status: string;
  created_at: number;
  decided_at: number | null;
  outcome: string | null;
}

const parse = (text: string | null): unknown => {
  if (text === null) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const STATUSES: readonly ChangeSetStatus[] = [
  'pending',
  'applied',
  'dismissed',
];

function fromRow(row: Row): ChangeSet {
  const source = parse(row.source) as ChangeSetSource | undefined;
  const rejected = parse(row.rejected);
  const outcome = parse(row.outcome) as ChangeSetOutcome | undefined;
  return {
    id: row.id,
    source:
      source && typeof source.label === 'string'
        ? source
        : { kind: 'assistant', label: 'Assistant' },
    ...(row.source_text !== null ? { sourceText: row.source_text } : {}),
    ops: storedOps(parse(row.ops)),
    rejected: Array.isArray(rejected) ? (rejected as RejectedOp[]) : [],
    status: STATUSES.includes(row.status as ChangeSetStatus)
      ? (row.status as ChangeSetStatus)
      : 'dismissed',
    createdAt: row.created_at,
    decidedAt: row.decided_at,
    ...(outcome ? { outcome } : {}),
  };
}

/** An outcome as kept: why an op was refused, redacted. */
const outcomeJson = (outcome: ChangeSetOutcome | undefined) =>
  outcome
    ? JSON.stringify({
        ...outcome,
        refused: outcome.refused.map((one) => ({
          ...one,
          error: redactErrorText(one.error),
        })),
      })
    : null;

export function createChangeSetRepository(
  db: Database,
  now: () => number = Date.now,
): ChangeSetRepository {
  const insert = db.prepare(
    `INSERT OR REPLACE INTO change_sets
       (id, source, source_text, ops, rejected, status, created_at, decided_at, outcome)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const byId = db.prepare('SELECT * FROM change_sets WHERE id = ?');
  const waiting = db.prepare(
    "SELECT * FROM change_sets WHERE status = 'pending' ORDER BY created_at",
  );
  const decide = db.prepare(
    "UPDATE change_sets SET status = ?, decided_at = ?, outcome = ? WHERE id = ? AND status = 'pending'",
  );
  const prune = db.prepare(
    "DELETE FROM change_sets WHERE status != 'pending' AND decided_at < ?",
  );

  const write = (set: ChangeSet) => {
    insert.run(
      set.id,
      JSON.stringify(set.source),
      set.sourceText ?? null,
      JSON.stringify(set.ops),
      JSON.stringify(set.rejected),
      set.status,
      set.createdAt,
      set.decidedAt,
      outcomeJson(set.outcome),
    );
  };

  return {
    create(set) {
      prune.run(now() - KEEP_DECIDED);
      write(set);
    },
    get(id) {
      const row = byId.get(id) as Row | undefined;
      return row ? fromRow(row) : null;
    },
    pending() {
      return rowsOf<Row>(waiting.all()).map(fromRow);
    },
    decide(id, status, at, outcome) {
      const changed = decide.run(status, at, outcomeJson(outcome), id).changes;
      return Number(changed) > 0;
    },
    restore: write,
  };
}
