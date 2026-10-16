import type { Database } from './database';

/** Someone the app knows from Jira: commenters, worklog authors, assignees, reporters. */
export interface PersonRow {
  id: string;
  name: string;
  avatarUrl?: string;
}

export interface PeopleRepository {
  /**
   * People whose name contains `query` (any case), the most often seen
   * first: for `@` mentions, offline.
   */
  search(query: string, limit: number): PersonRow[];
}

export function createPeopleRepository(db: Database): PeopleRepository {
  const search = db.prepare(
    `SELECT id, MAX(name) AS name, MAX(avatar) AS avatar FROM (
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
         FROM issues
     )
     WHERE id IS NOT NULL AND name IS NOT NULL
       AND name LIKE '%' || :query || '%' COLLATE NOCASE
     GROUP BY id ORDER BY COUNT(*) DESC, name COLLATE NOCASE LIMIT :limit`,
  );
  return {
    search(query, limit) {
      return (
        search.all({ query: query.trim(), limit }) as {
          id: string;
          name: string;
          avatar: string | null;
        }[]
      ).map((row) => ({
        id: row.id,
        name: row.name,
        avatarUrl: row.avatar ?? undefined,
      }));
    },
  };
}
