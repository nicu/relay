// The `captures` table (docs/plans/capture.md): fragments the user sent to
// Relay, plain text only, with what was read from them and their context.

import {
  normalizeSource,
  type Capture,
  type CaptureAction,
  type CaptureMeta,
} from '../../shared/capture';
import { rowsOf, type Database } from './database';

interface Row {
  id: string;
  text: string;
  source: string;
  meta: string;
  keys: string;
  issue_key: string | null;
  epic_key: string | null;
  project_key: string | null;
  actions: string;
  created_at: number;
}

const parse = <T>(json: string, fallback: T): T => {
  try {
    const value = JSON.parse(json) as unknown;
    return (value ?? fallback) as T;
  } catch {
    return fallback;
  }
};

const toCapture = (row: Row): Capture => ({
  id: row.id,
  text: row.text,
  source: normalizeSource(row.source),
  meta: parse<CaptureMeta>(row.meta, {}),
  keys: parse<string[]>(row.keys, []),
  issueKey: row.issue_key,
  epicKey: row.epic_key,
  projectKey: row.project_key,
  actions: parse<CaptureAction[]>(row.actions, []),
  createdAt: row.created_at,
});

export interface CaptureRepository {
  /** Adds a capture, or writes one back as it was (an undo). */
  put(capture: Capture): void;
  get(id: string): Capture | null;
  /** Newest first; with `issueKey`, those linked to it. */
  list(filter?: { issueKey?: string; limit?: number }): Capture[];
  remove(ids: readonly string[]): number;
  /** Its context: the issue linked (null: none), its epic and project. */
  setContext(
    id: string,
    context: Pick<Capture, 'issueKey' | 'epicKey' | 'projectKey'>,
  ): void;
  /** What was made of it, newest last. */
  setActions(id: string, actions: CaptureAction[]): void;
  /** An issue made in the app got its Jira key: its captures follow it. */
  renameKey(from: string, to: string): number;
}

export function createCaptureRepository(db: Database): CaptureRepository {
  const put = db.prepare(
    `INSERT OR REPLACE INTO captures
       (id, text, source, meta, keys, issue_key, epic_key, project_key, actions, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  );
  const byId = db.prepare('SELECT * FROM captures WHERE id = ?');
  const newest = db.prepare(
    'SELECT * FROM captures ORDER BY created_at DESC, id LIMIT ?',
  );
  const ofIssue = db.prepare(
    'SELECT * FROM captures WHERE issue_key = ? ORDER BY created_at DESC, id LIMIT ?',
  );
  const remove = db.prepare('DELETE FROM captures WHERE id = ?');
  const context = db.prepare(
    'UPDATE captures SET issue_key = ?, epic_key = ?, project_key = ? WHERE id = ?',
  );
  const actions = db.prepare('UPDATE captures SET actions = ? WHERE id = ?');
  const rename = db.prepare(
    'UPDATE captures SET issue_key = ? WHERE issue_key = ?',
  );

  return {
    put(capture) {
      put.run(
        capture.id,
        capture.text,
        capture.source,
        JSON.stringify(capture.meta),
        JSON.stringify(capture.keys),
        capture.issueKey,
        capture.epicKey,
        capture.projectKey,
        JSON.stringify(capture.actions),
        capture.createdAt,
      );
    },
    get(id) {
      const row = byId.get(id) as Row | undefined;
      return row ? toCapture(row) : null;
    },
    list(filter = {}) {
      const limit = filter.limit ?? 500;
      const rows = filter.issueKey
        ? ofIssue.all(filter.issueKey, limit)
        : newest.all(limit);
      return rowsOf<Row>(rows).map(toCapture);
    },
    remove(ids) {
      let removed = 0;
      for (const id of ids) removed += Number(remove.run(id).changes);
      return removed;
    },
    setContext(id, { issueKey, epicKey, projectKey }) {
      context.run(issueKey, epicKey, projectKey, id);
    },
    setActions(id, list) {
      actions.run(JSON.stringify(list), id);
    },
    renameKey(from, to) {
      return Number(rename.run(to, from).changes);
    },
  };
}
