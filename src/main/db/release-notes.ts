// A release's notes as edited here (release readiness), in relay.db:
// written by main only, read by main and the read worker. Never Jira.

import { rowsOf, type Database } from './database';

export interface ReleaseNotesRepository {
  /** The edited lines of a release, by issue key. */
  edits(project: string, release: string): Record<string, string>;
  /** Sets one line's words; null puts the issue's summary back. */
  put(
    project: string,
    release: string,
    key: string,
    text: string | null,
    at: number,
  ): void;
}

export function createReleaseNotesRepository(
  db: Database,
): ReleaseNotesRepository {
  const select = db.prepare(
    'SELECT issue_key, text FROM release_notes WHERE project = ? AND release = ?',
  );
  const upsert = db.prepare(
    `INSERT INTO release_notes (project, release, issue_key, text, updated_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (project, release, issue_key)
     DO UPDATE SET text = excluded.text, updated_at = excluded.updated_at`,
  );
  const remove = db.prepare(
    'DELETE FROM release_notes WHERE project = ? AND release = ? AND issue_key = ?',
  );
  return {
    edits(project, release) {
      return Object.fromEntries(
        rowsOf<{ issue_key: string; text: string }>(
          select.all(project, release),
        ).map((row) => [row.issue_key, row.text]),
      );
    },
    put(project, release, key, text, at) {
      if (text === null) remove.run(project, release, key);
      else upsert.run(project, release, key, text, at);
    },
  };
}
