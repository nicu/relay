import type { StatusCategory } from '../../shared/data/models';
import type { ProjectStatuses } from '../../shared/data/rules';
import { rowsOf, transaction, type Database } from './database';

export interface StatusRow {
  id: string;
  name: string;
  category: StatusCategory;
}

export interface StatusRepository {
  /** Every project's statuses, projects by key, statuses in Jira's order. */
  all(): ProjectStatuses[];
  /** One project's statuses, in Jira's order (none stored: empty). */
  ofProject(projectKey: string): StatusRow[];
  /** A project's first status in the To do category, if stored. */
  firstNew(projectKey: string): StatusRow | null;
  replaceProject(projectKey: string, statuses: StatusRow[]): void;
  clear(): void;
}

export function createStatusRepository(db: Database): StatusRepository {
  const select = db.prepare(
    'SELECT * FROM project_statuses ORDER BY project_key, position',
  );
  const STATUS_COLUMNS = 'status_id AS id, name, category';
  const selectProject = db.prepare(
    `SELECT ${STATUS_COLUMNS} FROM project_statuses
      WHERE project_key = ? ORDER BY position`,
  );
  const selectFirstNew = db.prepare(
    `SELECT ${STATUS_COLUMNS} FROM project_statuses
      WHERE project_key = ? AND category = 'new' ORDER BY position LIMIT 1`,
  );
  const insert = db.prepare(
    `INSERT INTO project_statuses (project_key, status_id, name, category, position)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const remove = db.prepare(
    'DELETE FROM project_statuses WHERE project_key = ?',
  );
  return {
    all() {
      const projects = new Map<string, ProjectStatuses>();
      for (const row of select.all() as {
        project_key: string;
        status_id: string;
        name: string;
        category: string;
      }[]) {
        const project = projects.get(row.project_key) ?? {
          projectKey: row.project_key,
          statuses: [],
        };
        project.statuses.push({
          id: row.status_id,
          name: row.name,
          category: row.category as StatusCategory,
        });
        projects.set(row.project_key, project);
      }
      return [...projects.values()];
    },
    ofProject(projectKey) {
      return rowsOf<StatusRow>(selectProject.all(projectKey));
    },
    firstNew(projectKey) {
      return (selectFirstNew.get(projectKey) as StatusRow | undefined) ?? null;
    },
    replaceProject(projectKey, statuses) {
      transaction(db, () => {
        remove.run(projectKey);
        statuses.forEach((status, index) =>
          insert.run(
            projectKey,
            status.id,
            status.name,
            status.category,
            index,
          ),
        );
      });
    },
    clear() {
      db.exec('DELETE FROM project_statuses');
    },
  };
}
