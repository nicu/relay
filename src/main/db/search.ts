import type {
  ExcerptRun,
  Issue,
  IssueSearchResult,
} from '../../shared/data/models';
import { transaction, type Database } from './database';
import { ISSUE_COLUMNS, toIssue, type IssueRow } from './issues';

// Around each matched word in highlights and excerpts; never in Jira text.
const OPEN = '\u0002';
const CLOSE = '\u0003';
/** Words in an excerpt. */
const EXCERPT_WORDS = 14;
/** A key or the start of one: `CARS`, `cars-2`, `ONE-12`. */
const KEY_PREFIX = /^[A-Za-z][A-Za-z0-9_]*(-\d*)?$/;

/**
 * The FTS5 query for what someone typed: every word must appear, the last
 * one as a prefix (they may still be typing). Each word is quoted, so
 * punctuation and FTS syntax (`-`, `:`, `OR`) are plain text; `CARS-211`
 * becomes the phrase "cars 211". Null when there is nothing to look for.
 */
export function searchQuery(text: string): string | null {
  const words = text
    .split(/\s+/)
    .filter((word) => /[\p{L}\p{N}]/u.test(word))
    .map((word) => `"${word.replace(/"/g, '""')}"`);
  if (words.length === 0) return null;
  words[words.length - 1] += '*';
  return words.join(' ');
}

/**
 * Splits highlighted text into runs, on one line (an excerpt can span
 * paragraphs or comments); null when nothing in it matched.
 */
function runs(marked: string): ExcerptRun[] | null {
  if (!marked.includes(OPEN)) return null;
  const parts: ExcerptRun[] = [];
  const line = marked.replace(/\s+/g, ' ');
  for (const [index, piece] of line.split(OPEN).entries()) {
    if (index === 0) {
      if (piece) parts.push({ text: piece });
      continue;
    }
    const [hit, rest = ''] = piece.split(CLOSE);
    parts.push({ text: hit, hit: true });
    if (rest) parts.push({ text: rest });
  }
  return parts;
}

export interface SearchRepository {
  /**
   * Stored issues matching every word of `text` in their key, summary,
   * description or comments; best first (key and summary weigh most).
   * Text that looks like a key lists the issues whose key starts with it
   * first, as stemmed prefixes ("cars" → "car*") would rank them lower.
   */
  search(text: string, limit: number): IssueSearchResult[];
  /**
   * Stored issues whose key and summary hold every word of `text` (a
   * menu's field: `#` in an Assistant box): the key typed first, then the
   * most recently updated. No ranking or excerpts, so it stays a few ms
   * where `search` takes a third of a second on a short prefix.
   */
  find(text: string, limit: number): Issue[];
}

/**
 * Full-text search over stored issues (`issue_search`, migration 0009).
 * Triggers mark issues whose content changed; each search first rebuilds
 * their rows, so a sync never pays for indexing it might not need.
 */
export function createSearchRepository(db: Database): SearchRepository {
  const dropDirty = db.prepare(
    `DELETE FROM issue_search WHERE rowid IN (
       SELECT CAST(i.id AS INTEGER) FROM issues i
         JOIN issue_search_dirty d ON d.key = i.key)`,
  );
  const addDirty = db.prepare(
    `INSERT INTO issue_search (rowid, key, summary, description, comments)
     SELECT s.rowid, s.key, s.summary, s.description, s.comments
       FROM issue_search_source s
       JOIN issue_search_dirty d ON d.key = s.key`,
  );
  const clearDirty = db.prepare('DELETE FROM issue_search_dirty');
  const hasDirty = db.prepare('SELECT 1 FROM issue_search_dirty LIMIT 1');
  const select = db.prepare(
    `SELECT ${ISSUE_COLUMNS.map((column) => `i.${column}`).join(', ')},
            highlight(issue_search, 0, :open, :close) AS key_hit,
            highlight(issue_search, 1, :open, :close) AS summary_hit,
            snippet(issue_search, 2, :open, :close, '…', :words) AS description_hit,
            snippet(issue_search, 3, :open, :close, '…', :words) AS comments_hit
       FROM issue_search
       JOIN issues i ON CAST(i.id AS INTEGER) = issue_search.rowid
      WHERE issue_search MATCH :query
      ORDER BY bm25(issue_search, 10.0, 5.0, 2.0, 1.0), i.updated_at DESC
      LIMIT :limit`,
  );

  // `_` is a LIKE wildcard; keys can hold it.
  const selectKeyPrefix = db.prepare(
    `SELECT ${ISSUE_COLUMNS.join(', ')} FROM issues
      WHERE key LIKE :prefix ESCAPE '\\'
      ORDER BY length(key), key
      LIMIT :limit`,
  );

  // One statement per number of words, each word a substring of the row.
  const finders = new Map<number, ReturnType<Database['prepare']>>();
  const finder = (words: number) => {
    let statement = finders.get(words);
    if (!statement) {
      const each = Array.from(
        { length: words },
        (_, index) => `instr(lower(key || ' ' || summary), :w${index}) > 0`,
      ).join(' AND ');
      statement = db.prepare(
        `SELECT ${ISSUE_COLUMNS.join(', ')} FROM issues
          WHERE ${each}
          ORDER BY CASE WHEN lower(key) = :typed THEN 0
                        WHEN lower(key) LIKE :prefix ESCAPE '\\' THEN 1
                        ELSE 2 END,
                   updated_at DESC
          LIMIT :limit`,
      );
      finders.set(words, statement);
    }
    return statement;
  };

  const catchUp = () => {
    if (!hasDirty.get()) return;
    transaction(db, () => {
      dropDirty.run();
      addDirty.run();
      clearDirty.run();
    });
  };

  return {
    search(text, limit) {
      const query = searchQuery(text);
      if (!query) return [];
      const typed = text.trim();
      const byKey = KEY_PREFIX.test(typed)
        ? (
            selectKeyPrefix.all({
              prefix: `${typed.replace(/_/g, '\\_')}%`,
              limit,
            }) as unknown as IssueRow[]
          ).map(toIssue)
        : [];
      const keys = new Set(byKey.map((issue) => issue.key));
      catchUp();
      const rows = select.all({
        query,
        limit,
        open: OPEN,
        close: CLOSE,
        words: EXCERPT_WORDS,
      }) as unknown as (IssueRow & {
        key_hit: string;
        summary_hit: string;
        description_hit: string;
        comments_hit: string;
      })[];
      const found = rows
        .filter((row) => !keys.has(row.key))
        .map((row): IssueSearchResult => {
          const issue = toIssue(row);
          // Matched on what the result already shows: no excerpt needed.
          if (row.key_hit.includes(OPEN) || row.summary_hit.includes(OPEN))
            return issue;
          const description = runs(row.description_hit);
          if (description)
            return {
              ...issue,
              match: { field: 'description', excerpt: description },
            };
          const comments = runs(row.comments_hit);
          return comments
            ? { ...issue, match: { field: 'comments', excerpt: comments } }
            : issue;
        });
      return [...byKey, ...found].slice(0, limit);
    },
    find(text, limit) {
      const typed = text.trim().toLowerCase();
      const words = typed.split(/\s+/).filter(Boolean);
      if (words.length === 0) return [];
      const params: Record<string, string | number> = {
        typed,
        prefix: `${typed.replace(/[\\%_]/g, '\\$&')}%`,
        limit,
      };
      words.forEach((word, index) => (params[`w${index}`] = word));
      return (finder(words.length).all(params) as unknown as IssueRow[]).map(
        toIssue,
      );
    },
  };
}
