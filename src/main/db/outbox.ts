import type {
  OutboxKind,
  OutboxOrigin,
  OutboxState,
} from '../../shared/data/outbox';
import { redactErrorText } from '../../shared/errors';
import { rowsOf, transaction, type Database } from './database';

/** One `outbox` row, with its JSON columns parsed. */
export interface OutboxOp {
  id: number;
  issueKey: string;
  kind: OutboxKind;
  target: string;
  payload: unknown;
  base: unknown;
  state: OutboxState;
  attempts: number;
  nextAt: number;
  error: string | null;
  origin: OutboxOrigin;
  createdAt: number;
  /** Jira's value when the op was found in conflict. */
  theirs: unknown;
}

export type NewOutboxOp = Pick<
  OutboxOp,
  'issueKey' | 'kind' | 'target' | 'payload' | 'base' | 'origin' | 'createdAt'
>;

interface Row {
  id: number;
  issue_key: string;
  kind: string;
  target: string;
  payload: string;
  base: string;
  state: string;
  attempts: number;
  next_at: number;
  error: string | null;
  origin: string;
  created_at: number;
  theirs: string | null;
}

const parse = (json: string): unknown => {
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return null;
  }
};

const toOp = (row: Row): OutboxOp => ({
  id: row.id,
  issueKey: row.issue_key,
  kind: row.kind as OutboxKind,
  target: row.target,
  payload: parse(row.payload),
  base: parse(row.base),
  state: row.state as OutboxState,
  attempts: row.attempts,
  nextAt: row.next_at,
  error: row.error,
  origin: row.origin as OutboxOrigin,
  createdAt: row.created_at,
  theirs: row.theirs === null ? undefined : parse(row.theirs),
});

export interface OutboxRepository {
  /** Queues an op; returns its id. */
  add(op: NewOutboxOp): number;
  get(id: number): OutboxOp | null;
  /** Every op, in push order. */
  all(): OutboxOp[];
  /** One issue's ops (or several issues'), in push order. */
  byIssues(keys: string[]): OutboxOp[];
  /** Issues with any op. */
  issueKeys(): string[];
  /** The ops of these kinds, in push order. */
  byKinds(kinds: OutboxKind[]): OutboxOp[];
  /** When the soonest queued op backing off past `now` is due; null: none is. */
  nextDue(now: number): number | null;
  /** Records a push attempt's outcome. */
  setState(
    id: number,
    state: OutboxState,
    options?: { error?: string | null; nextAt?: number; attempt?: boolean },
  ): void;
  /** Ops left `pushing` (the app quit mid-request) go back to `queued`; returns their ids. */
  resetPushing(): number[];
  remove(id: number): void;
  /** Replaces a queued op's new value (a later change merged into it). */
  setPayload(id: number, payload: unknown): void;
  /** Marks an op in conflict, with Jira's value then. */
  setConflict(id: number, theirs: unknown, error: string): void;
  /** Keep mine: Jira's value becomes the base, and it goes again. */
  keepMine(id: number): void;
  /** An issue created in the app got its key: its ops follow it. */
  renameIssue(from: string, to: string): void;
  /** Points later ops at Jira's id once a row the app made was pushed. */
  retarget(issueKey: string, from: string, to: string): void;
  /** Remembers what Jira called a row the app made. */
  mapId(localId: string, jiraId: string): void;
  /** Jira's id for a row the app made, once pushed. */
  jiraId(localId: string): string | null;
}

export function createOutboxRepository(db: Database): OutboxRepository {
  const insert = db.prepare(
    `INSERT INTO outbox (issue_key, kind, target, payload, base, origin, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  );
  const selectOne = db.prepare('SELECT * FROM outbox WHERE id = ?');
  const selectAll = db.prepare('SELECT * FROM outbox ORDER BY id');
  const selectIssues = db.prepare(
    `SELECT * FROM outbox WHERE issue_key IN (SELECT value FROM json_each(?))
      ORDER BY id`,
  );
  const selectKeys = db.prepare('SELECT DISTINCT issue_key FROM outbox');
  const selectKinds = db.prepare(
    `SELECT * FROM outbox WHERE kind IN (SELECT value FROM json_each(?))
      ORDER BY id`,
  );
  const selectNextDue = db.prepare(
    "SELECT MIN(next_at) AS at FROM outbox WHERE state = 'queued' AND next_at > ?",
  );
  const update = db.prepare(
    `UPDATE outbox SET state = :state, error = :error, next_at = :next_at,
       attempts = attempts + :attempt WHERE id = :id`,
  );
  const selectPushing = db.prepare(
    "SELECT id FROM outbox WHERE state = 'pushing'",
  );
  const unpush = db.prepare(
    "UPDATE outbox SET state = 'queued' WHERE state = 'pushing'",
  );
  const remove = db.prepare('DELETE FROM outbox WHERE id = ?');
  const conflict = db.prepare(
    "UPDATE outbox SET state = 'conflict', theirs = ?, error = ? WHERE id = ?",
  );
  const keepMine = db.prepare(
    `UPDATE outbox SET base = COALESCE(theirs, base), theirs = NULL,
       state = 'queued', error = NULL, next_at = 0 WHERE id = ?`,
  );
  const updatePayload = db.prepare(
    'UPDATE outbox SET payload = ? WHERE id = ?',
  );
  const retarget = db.prepare(
    'UPDATE outbox SET target = ? WHERE issue_key = ? AND target = ?',
  );
  const upsertId = db.prepare(
    `INSERT INTO outbox_ids (local_id, jira_id) VALUES (?, ?)
     ON CONFLICT (local_id) DO UPDATE SET jira_id = excluded.jira_id`,
  );
  const selectId = db.prepare(
    'SELECT jira_id FROM outbox_ids WHERE local_id = ?',
  );

  return {
    add(op) {
      const result = insert.run(
        op.issueKey,
        op.kind,
        op.target,
        JSON.stringify(op.payload ?? null),
        JSON.stringify(op.base ?? null),
        op.origin,
        op.createdAt,
      );
      return Number(result.lastInsertRowid);
    },
    get(id) {
      const row = selectOne.get(id) as Row | undefined;
      return row ? toOp(row) : null;
    },
    all() {
      return rowsOf<Row>(selectAll.all()).map(toOp);
    },
    byIssues(keys) {
      return rowsOf<Row>(selectIssues.all(JSON.stringify(keys))).map(toOp);
    },
    issueKeys() {
      return (selectKeys.all() as { issue_key: string }[]).map(
        (row) => row.issue_key,
      );
    },
    byKinds(kinds) {
      return rowsOf<Row>(selectKinds.all(JSON.stringify(kinds))).map(toOp);
    },
    nextDue(now) {
      return (selectNextDue.get(now) as { at: number | null }).at;
    },
    setState(id, state, { error = null, nextAt = 0, attempt = false } = {}) {
      update.run({
        id,
        state,
        error: redactErrorText(error) ?? null,
        next_at: nextAt,
        attempt: attempt ? 1 : 0,
      });
    },
    resetPushing() {
      return transaction(db, () => {
        const ids = (selectPushing.all() as { id: number }[]).map((r) => r.id);
        unpush.run();
        return ids;
      });
    },
    remove(id) {
      remove.run(id);
    },
    setConflict(id, theirs, error) {
      conflict.run(JSON.stringify(theirs ?? null), redactErrorText(error), id);
    },
    keepMine(id) {
      keepMine.run(id);
    },
    setPayload(id, payload) {
      updatePayload.run(JSON.stringify(payload ?? null), id);
    },
    renameIssue(from, to) {
      db.prepare('UPDATE outbox SET issue_key = ? WHERE issue_key = ?').run(
        to,
        from,
      );
      db.prepare('UPDATE outbox SET target = ? WHERE target = ?').run(to, from);
    },
    retarget(issueKey, from, to) {
      retarget.run(to, issueKey, from);
    },
    mapId(localId, jiraId) {
      upsertId.run(localId, jiraId);
    },
    jiraId(localId) {
      const row = selectId.get(localId) as { jira_id: string } | undefined;
      return row?.jira_id ?? null;
    },
  };
}
