import type {
  DocFetchStatus,
  DocSnapshotInfo,
  ProjectDoc,
} from '../../shared/docs/model';
import { rowsOf, type Database } from './database';

/**
 * Doc sources' own tables (docs/plans/doc-sources.md): a project's docs
 * (Relay only) and each doc's last fetch. The snapshots are knowledge log
 * items (`doc:<url>`), read here for their title, date and versions.
 */
export interface DocRepository {
  /** A project's docs (every project's without one), oldest first. */
  projectDocs(project?: string): ProjectDoc[];
  projectDoc(id: string): ProjectDoc | null;
  /** Adds a project doc, or puts one back as it was (undo, redo). */
  putProjectDoc(doc: ProjectDoc): void;
  removeProjectDoc(id: string): void;
  /** Records a fetch's outcome. */
  recordFetch(fetch: {
    url: string;
    status: DocFetchStatus;
    triedAt: number;
    error: string | null;
  }): void;
  /** Every doc's last fetch, with its latest snapshot's title, date and versions. */
  snapshots(): DocSnapshotInfo[];
}

interface ProjectDocRow {
  id: string;
  project_key: string;
  url: string;
  title: string;
  created_at: number;
}

interface SnapshotRow {
  url: string;
  status: DocFetchStatus;
  tried_at: number;
  error: string | null;
  title: string | null;
  fetched_at: number | null;
  versions: number;
}

const toProjectDoc = (row: ProjectDocRow): ProjectDoc => ({
  id: row.id,
  project: row.project_key,
  url: row.url,
  title: row.title,
  createdAt: row.created_at,
});

export function createDocRepository(db: Database): DocRepository {
  const selectAll = db.prepare(
    `SELECT * FROM project_docs ORDER BY created_at, id`,
  );
  const selectOfProject = db.prepare(
    `SELECT * FROM project_docs WHERE project_key = ? ORDER BY created_at, id`,
  );
  const selectOne = db.prepare(`SELECT * FROM project_docs WHERE id = ?`);
  const upsert = db.prepare(
    `INSERT INTO project_docs (id, project_key, url, title, created_at)
     VALUES (:id, :project_key, :url, :title, :created_at)
     ON CONFLICT (id) DO UPDATE SET project_key = excluded.project_key,
       url = excluded.url, title = excluded.title, created_at = excluded.created_at`,
  );
  const deleteOne = db.prepare(`DELETE FROM project_docs WHERE id = ?`);
  const upsertFetch = db.prepare(
    `INSERT INTO doc_fetches (url, status, tried_at, error)
     VALUES (?, ?, ?, ?)
     ON CONFLICT (url) DO UPDATE SET status = excluded.status,
       tried_at = excluded.tried_at, error = excluded.error`,
  );
  const selectSnapshots = db.prepare(
    `SELECT f.url, f.status, f.tried_at, f.error,
            json_extract(k.item, '$.content.title') AS title,
            k.occurred_at AS fetched_at,
            COALESCE(k.version, 0) AS versions
       FROM doc_fetches f
       LEFT JOIN knowledge_items k
         ON k.id = 'doc:' || f.url
        AND k.version = (SELECT MAX(version) FROM knowledge_items WHERE id = k.id)
      ORDER BY f.url`,
  );

  return {
    projectDocs(project) {
      return rowsOf<ProjectDocRow>(
        project ? selectOfProject.all(project) : selectAll.all(),
      ).map(toProjectDoc);
    },
    projectDoc(id) {
      const row = selectOne.get(id) as ProjectDocRow | undefined;
      return row ? toProjectDoc(row) : null;
    },
    putProjectDoc(doc) {
      upsert.run({
        id: doc.id,
        project_key: doc.project,
        url: doc.url,
        title: doc.title,
        created_at: doc.createdAt,
      });
    },
    removeProjectDoc(id) {
      deleteOne.run(id);
    },
    recordFetch({ url, status, triedAt, error }) {
      upsertFetch.run(url, status, triedAt, error);
    },
    snapshots() {
      return rowsOf<SnapshotRow>(selectSnapshots.all()).map((row) => ({
        url: row.url,
        status: row.status,
        triedAt: row.tried_at,
        error: row.error,
        title: row.title,
        fetchedAt: row.fetched_at,
        versions: row.versions,
      }));
    },
  };
}
