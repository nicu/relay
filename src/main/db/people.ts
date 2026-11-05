import type { Person } from '../../shared/data/models';
import type { Database } from './database';

/** Someone the app knows from Jira: commenters, worklog authors, assignees, reporters. */
export type PersonRow = Person;

export interface PeopleRepository {
  /**
   * People whose name contains `query` (any case), the most often seen
   * first: for `@` mentions, offline.
   */
  search(query: string, limit: number): PersonRow[];
  /** Someone by account id, as last seen: their name before Jira answers. */
  byId(id: string): PersonRow | null;
  /** Everyone, the most often seen first: where a mention's name ends. */
  all(): PersonRow[];
}

// Everyone the app has seen, one row per sighting.
const SEEN = `
       SELECT author_id AS id, author_name AS name, author_avatar AS avatar
         FROM issue_comments
       UNION ALL
       SELECT author_id, author_name, author_avatar FROM issue_worklogs
       UNION ALL
       SELECT json_extract(raw, '$.fields.assignee.accountId'),
              json_extract(raw, '$.fields.assignee.displayName'),
              json_extract(raw, '$.fields.assignee.avatarUrls."48x48"')
         FROM issues
       UNION ALL
       SELECT json_extract(raw, '$.fields.reporter.accountId'),
              json_extract(raw, '$.fields.reporter.displayName'),
              json_extract(raw, '$.fields.reporter.avatarUrls."48x48"')
         FROM issues`;

type Found = { id: string; name: string; avatar: string | null };
const person = (row: Found): PersonRow => ({
  id: row.id,
  name: row.name,
  avatarUrl: row.avatar ?? undefined,
});

export function createPeopleRepository(db: Database): PeopleRepository {
  const search = db.prepare(
    `SELECT id, MAX(name) AS name, MAX(avatar) AS avatar FROM (${SEEN}
     )
     WHERE id IS NOT NULL AND name IS NOT NULL
       AND name LIKE '%' || :query || '%' COLLATE NOCASE
     GROUP BY id ORDER BY COUNT(*) DESC, name COLLATE NOCASE LIMIT :limit`,
  );
  // A name that is the account id was only a placeholder, never theirs.
  const byId = db.prepare(
    `SELECT id, MAX(name) AS name, MAX(avatar) AS avatar FROM (${SEEN}
     )
     WHERE id = :id AND name IS NOT NULL AND name <> id
     GROUP BY id`,
  );
  const all = db.prepare(
    `SELECT id, MAX(name) AS name, MAX(avatar) AS avatar FROM (${SEEN}
     )
     WHERE id IS NOT NULL AND name IS NOT NULL AND name <> id
     GROUP BY id ORDER BY COUNT(*) DESC`,
  );
  return {
    all() {
      return (all.all() as Found[]).map(person);
    },
    search(query, limit) {
      return (search.all({ query: query.trim(), limit }) as Found[]).map(
        person,
      );
    },
    byId(id) {
      const found = byId.get({ id }) as Found | undefined;
      return found ? person(found) : null;
    },
  };
}
