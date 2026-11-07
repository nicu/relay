import type { Issue } from '../../shared/data/models';
import { keyMentions } from '../../shared/mentions';
import { rowsOf, transaction, type Database } from './database';
import { issueSelect, toIssue, type IssueFactRow } from './issues';

/** Where in an issue a stored mention is. */
export type StoredMentionKind = 'description' | 'comment' | 'field';

/** One stored place naming a key, with what the read shows of it. */
export interface StoredMention {
  /** The key it names. */
  key: string;
  /** The issue whose text it is. */
  issue: Issue;
  kind: StoredMentionKind;
  /** The comment's or field's id; '' for the description. */
  sourceId: string;
  /** Where the key first is in `text`. */
  offset: number;
  /** The place's text (Markdown), as search reads it. */
  text: string;
  /** A comment's author and when it was written. */
  author: string | null;
  at: number | null;
  /** A field's name as the issue's edit screen gives it. */
  fieldName: string | null;
  /** The two issues have a Jira link, or one is the other's parent or epic. */
  linked: boolean;
}

export interface MentionRepository {
  /**
   * Rebuilds the rows of up to `limit` issues whose text changed since
   * (`issue_mentions_dirty`; all of them without one); how many it rebuilt.
   * Reads never do it (features/indexing.ts does, after a change).
   */
  catchUp(limit?: number): number;
  /** The stored places naming `key` (but its own), newest issue first. */
  of(key: string): StoredMention[];
}

type MentionRow = IssueFactRow & {
  m_key: string;
  m_kind: StoredMentionKind;
  m_source_id: string;
  m_offset: number;
  m_text: string | null;
  m_author: string | null;
  m_at: number | null;
  m_field_name: string | null;
  m_linked: number;
};

/** A link in `raw`'s issue links naming `key`. */
const linksTo = (raw: string, key: string) =>
  `EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(${raw}) THEN ${raw} END, '$.fields.issuelinks') l
            WHERE json_extract(l.value, '$.inwardIssue.key') = ${key}
               OR json_extract(l.value, '$.outwardIssue.key') = ${key})`;

/**
 * Backlinks (docs/data-layer.md › Mentions): `issue_mentions` holds, per
 * issue, the keys its description, comments and rich-text fields name.
 * Triggers mark issues whose text changed; each read rebuilds their rows
 * first from the same text search reads, so a sync never pays for it.
 */
export function createMentionRepository(db: Database): MentionRepository {
  const hasDirty = db.prepare('SELECT 1 FROM issue_mentions_dirty LIMIT 1');
  const dirtyKeys = db.prepare(
    'SELECT key FROM issue_mentions_dirty ORDER BY key LIMIT :limit',
  );
  const clearKey = db.prepare('DELETE FROM issue_mentions_dirty WHERE key = ?');
  const dropOf = db.prepare('DELETE FROM issue_mentions WHERE source_key = ?');
  const detailsOf = db.prepare(
    'SELECT description_md, rich_fields FROM issue_details WHERE key = ?',
  );
  const commentsOf = db.prepare(
    'SELECT id, body_md FROM issue_comments WHERE issue_key = ?',
  );
  const insert = db.prepare(
    `INSERT OR IGNORE INTO issue_mentions
       (key, source_key, source_kind, source_id, offset)
     VALUES (?, ?, ?, ?, ?)`,
  );
  const select = db.prepare(
    `SELECT ${issueSelect('i')},
            m.key AS m_key,
            m.source_kind AS m_kind,
            m.source_id AS m_source_id,
            m.offset AS m_offset,
            CASE m.source_kind
              WHEN 'description' THEN d.description_md
              WHEN 'comment' THEN c.body_md
              ELSE json_extract(d.rich_fields, '$."' || m.source_id || '".md')
            END AS m_text,
            c.author_name AS m_author,
            c.created_at AS m_at,
            (SELECT json_extract(s.value, '$.name')
               FROM json_each(coalesce(d.field_screen, '[]')) s
              WHERE json_extract(s.value, '$.id') = m.source_id) AS m_field_name,
            (i.parent_key = m.key OR i.epic_key = m.key
             OR ${linksTo('i.raw', 'm.key')}
             OR EXISTS (SELECT 1 FROM issues t
                         WHERE t.key = m.key
                           AND (t.parent_key = i.key OR t.epic_key = i.key
                                OR ${linksTo('t.raw', 'i.key')}))) AS m_linked
       FROM issue_mentions m
       JOIN issues i ON i.key = m.source_key
       LEFT JOIN issue_details d ON d.key = m.source_key
       LEFT JOIN issue_comments c
         ON m.source_kind = 'comment' AND c.id = m.source_id
      WHERE m.key = ?
      ORDER BY i.updated_at DESC, i.key,
               CASE m.source_kind WHEN 'description' THEN 0
                                  WHEN 'field' THEN 1 ELSE 2 END,
               c.created_at, m.source_id`,
  );

  const rebuild = (sourceKey: string) => {
    dropOf.run(sourceKey);
    const add = (kind: StoredMentionKind, id: string, text: string) => {
      for (const { key, offset } of keyMentions(text, sourceKey)) {
        insert.run(key, sourceKey, kind, id, offset);
      }
    };
    const details = detailsOf.get(sourceKey) as
      | { description_md: string; rich_fields: string | null }
      | undefined;
    if (details) {
      add('description', '', details.description_md);
      for (const [id, value] of Object.entries(fieldsOf(details.rich_fields))) {
        if (typeof value?.md === 'string') add('field', id, value.md);
      }
    }
    for (const comment of commentsOf.all(sourceKey) as {
      id: string;
      body_md: string;
    }[]) {
      add('comment', comment.id, comment.body_md);
    }
  };

  const catchUp = (limit = -1) => {
    if (!hasDirty.get()) return 0;
    return transaction(db, () => {
      const keys = dirtyKeys.all({ limit }) as { key: string }[];
      for (const { key } of keys) {
        rebuild(key);
        clearKey.run(key);
      }
      return keys.length;
    });
  };

  return {
    catchUp,
    of(key) {
      return rowsOf<MentionRow>(select.all(key)).map((row) => ({
        key: row.m_key,
        issue: toIssue(row),
        kind: row.m_kind,
        sourceId: row.m_source_id,
        offset: row.m_offset,
        text: row.m_text ?? '',
        author: row.m_author,
        at: row.m_at,
        fieldName: row.m_field_name,
        linked: row.m_linked === 1,
      }));
    },
  };
}

/** `issue_details.rich_fields` read: `{ id: { md, adf } }`, or none. */
function fieldsOf(json: string | null): Record<string, { md?: unknown }> {
  if (!json) return {};
  try {
    const parsed = JSON.parse(json) as unknown;
    return parsed && typeof parsed === 'object'
      ? (parsed as Record<string, { md?: unknown }>)
      : {};
  } catch {
    return {};
  }
}
