import { adfMentionedPeople } from '../../shared/adf';
import type {
  CommentFilter,
  ExcerptRun,
  FoundComments,
  Issue,
  IssueSearchResult,
} from '../../shared/data/models';
import { EXCERPT_WORDS, excerptOf } from '../../shared/excerpt';
import { parseSearch } from '../../shared/issue-search';
import type { StoredComment } from '../../shared/search-page';
import { rowsOf, transaction, type Database } from './database';
import { issueSelect, toIssue, type IssueFactRow } from './issues';
import { planSearch, type SearchContext, type SearchPlan } from './search-plan';
import { formatDuration } from '../../shared/format';

// Around each matched word in highlights and excerpts; never in Jira text.
const OPEN = '\u0002';
const CLOSE = '\u0003';
/** A key or the start of one: `CARS`, `cars-2`, `ONE-12`. */
const KEY_PREFIX = /^[A-Za-z][A-Za-z0-9_]*(-\d*)?$/;
/** A key's number alone: `404` (PAY-404, ONE-404). */
const KEY_NUMBER = /^\d+$/;
/** Statements kept for searches of different shapes (operators, words). */
const MAX_STATEMENTS = 64;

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

/**
 * One thing someone did on an issue, in a few words: "logged 2h",
 * "Status: To Do → Done", "assigned to Ana Pop", their comment's start.
 */
function activityText(kind: string, detail: string): string | null {
  if (kind === 'worklog') {
    const seconds = Number(detail);
    return seconds > 0 ? `logged ${formatDuration(seconds)}` : 'logged work';
  }
  let payload: Record<string, unknown> = {};
  try {
    payload = JSON.parse(detail) as Record<string, unknown>;
  } catch {
    // An event without its details: its kind still says what happened.
  }
  const text = (key: string) =>
    typeof payload[key] === 'string' ? (payload[key] as string) : '';
  switch (kind) {
    case 'status':
      return `Status: ${text('from')} → ${text('to')}`;
    case 'comment':
    case 'mention': {
      const excerpt = excerptOf(text('body'), []);
      return excerpt ? excerpt.map((run) => run.text).join('') : 'commented';
    }
    case 'assigned':
      return text('to') ? `assigned to ${text('to')}` : 'changed the assignee';
    case 'created':
      return 'created it';
    case 'link':
      return text('linkedKey') ? `linked ${text('linkedKey')}` : 'linked it';
    case 'field':
      return text('field') ? `changed ${text('field')}` : 'changed it';
    default:
      return null;
  }
}

export interface SearchRepository {
  /**
   * Stored issues matching `text`: its words in their key, summary,
   * description or comments, and its operators (`comment:`, `from:`,
   * `is:open`, ...; shared/issue-search.ts); best first (key and summary
   * weigh most), the newest first when no words rank them. Text that looks
   * like a key lists the issues whose key starts with it first, as stemmed
   * prefixes ("cars" → "car*") would rank them lower; a number alone lists
   * the issues it numbers in any project first, then the text holding it.
   * Among matches about as good, those the user worked on come first
   * (assigned, raised, logged time on, commented, or marked worked on:
   * `WORKED_ON`).
   */
  search(text: string, limit: number): IssueSearchResult[];
  /**
   * Stored issues whose key and summary hold every word of `text` (a
   * menu's field: `#` in an Assistant box): the key typed first, then the
   * most recently updated. No ranking or excerpts, so it stays a few ms
   * where `search` takes a third of a second on a short prefix.
   */
  find(text: string, limit: number): Issue[];
  /**
   * Stored comments, newest first, by who wrote them and who they
   * @-mention, kept apart: `author` is the writer only (as `by:`),
   * `mentions` someone named in the text (as `mentions:`), never its writer.
   */
  comments(filter: CommentFilter): FoundComments;
  /**
   * These issues' stored comments and descriptions, as written: the Search
   * page finds the line in them holding the words (`searchComments`).
   * A description's time is its issue's last update.
   */
  texts(keys: readonly string[]): {
    comments: StoredComment[];
    descriptions: { key: string; text: string; at: number }[];
  };
  /**
   * Rebuilds the index rows of up to `limit` issues whose content changed
   * (`issue_search_dirty`; all of them without one); how many it rebuilt.
   * Reads never do it: they use the index as it stands, so they can run on
   * a read-only connection (main's indexing job, features/indexing.ts).
   */
  catchUp(limit?: number): number;
}

/** `comments`: how many when not asked, and at most. */
const COMMENTS_DEFAULT = 100;
const COMMENTS_MAX = 500;

type FoundCommentRow = {
  issue_key: string;
  summary: string;
  id: string;
  author_id: string | null;
  author_name: string | null;
  body_md: string;
  body_adf: string | null;
  created_at: number;
  updated_at: number;
};

const likeEscaped = (value: string) => value.replace(/[\\%_]/g, '\\$&');

const parsedAdf = (json: string | null) => {
  if (!json) return undefined;
  try {
    return JSON.parse(json) as unknown;
  } catch {
    return undefined;
  }
};

type SearchRow = IssueFactRow & {
  key_hit?: string;
  summary_hit?: string;
  description_hit?: string;
  comments_hit?: string;
  from_hit?: string | null;
  from_act?: string | null;
  rich_fields?: string | null;
  field_screen?: string | null;
};

/**
 * How much the user has done on issue `i`, 0 to 5: it is theirs, they
 * raised it, logged time on it, wrote a comment on it (`:me`, their
 * account id; null counts none of the people ones), it's marked worked on
 * (`issue_worked_on`: was theirs, moved by them). Search weighs its rank
 * by it, so among matches about as good, the ones they worked on come first.
 */
const WORKED_ON = `(coalesce(i.assignee_id = :me, 0)
  + EXISTS (SELECT 1 FROM issue_people p WHERE p.key = i.key AND p.reporter_id = :me)
  + EXISTS (SELECT 1 FROM worklogs w WHERE w.issue_key = i.key)
  + EXISTS (SELECT 1 FROM issue_comments c WHERE c.issue_key = i.key AND c.author_id = :me)
  + EXISTS (SELECT 1 FROM issue_worked_on o WHERE o.issue_id = i.id))`;

/**
 * Full-text search over stored issues (`issue_search`, migration 0009),
 * with operators over the stored tables. Triggers mark issues whose
 * content changed; `catchUp` rebuilds their rows a chunk at a time, after
 * the change (features/indexing.ts), never inside a search.
 */
export function createSearchRepository(
  db: Database,
  context: SearchContext,
): SearchRepository {
  // The same chunk in each statement: the first `:limit` dirty keys, read
  // three times inside one transaction.
  const chunk = 'SELECT key FROM issue_search_dirty ORDER BY key LIMIT :limit';
  const dropDirty = db.prepare(
    `DELETE FROM issue_search WHERE rowid IN (
       SELECT CAST(i.id AS INTEGER) FROM issues i WHERE i.key IN (${chunk}))`,
  );
  const addDirty = db.prepare(
    `INSERT INTO issue_search (rowid, key, summary, description, comments)
     SELECT s.rowid, s.key, s.summary, s.description, s.comments
       FROM issue_search_source s WHERE s.key IN (${chunk})`,
  );
  const clearDirty = db.prepare(
    `DELETE FROM issue_search_dirty WHERE key IN (${chunk})`,
  );
  const hasDirty = db.prepare('SELECT 1 FROM issue_search_dirty LIMIT 1');

  // `_` is a LIKE wildcard; keys can hold it.
  const selectKeyPrefix = db.prepare(
    `SELECT ${issueSelect()} FROM issues i
      WHERE key LIKE :prefix ESCAPE '\\'
      ORDER BY length(key), ${WORKED_ON} DESC, key
      LIMIT :limit`,
  );
  const selectKeyNumber = db.prepare(
    `SELECT ${issueSelect()} FROM issues i
      WHERE key LIKE '%-' || :number
      ORDER BY ${WORKED_ON} DESC, updated_at DESC
      LIMIT :limit`,
  );

  // One statement per shape of search, by its SQL.
  const statements = new Map<string, ReturnType<Database['prepare']>>();
  const statement = (sql: string) => {
    let prepared = statements.get(sql);
    if (!prepared) {
      if (statements.size >= MAX_STATEMENTS) statements.clear();
      prepared = db.prepare(sql);
      statements.set(sql, prepared);
    }
    return prepared;
  };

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
        `SELECT ${issueSelect()} FROM issues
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

  // The Search page's lines: these issues' comments and descriptions.
  const selectTexts = {
    comments: db.prepare(
      `SELECT c.id, c.issue_key, c.author_id, c.author_name, c.author_avatar,
              c.body_md, c.created_at
         FROM issue_comments c
        WHERE c.issue_key IN (SELECT value FROM json_each(?))
        ORDER BY c.created_at DESC, c.id`,
    ),
    descriptions: db.prepare(
      `SELECT d.key, d.description_md, i.updated_at
         FROM issue_details d JOIN issues i ON i.key = d.key
        WHERE d.key IN (SELECT value FROM json_each(?))
          AND d.description_md != ''`,
    ),
  };

  const catchUp = (limit = -1) => {
    if (!hasDirty.get()) return 0;
    return transaction(db, () => {
      dropDirty.run({ limit });
      addDirty.run({ limit });
      return Number(clearDirty.run({ limit }).changes);
    });
  };

  /** The SQL a plan runs: ranked by FTS when it has words, else newest first. */
  const sqlOf = (plan: SearchPlan) => {
    const columns = [
      issueSelect('i'),
      ...(plan.match
        ? [
            'highlight(issue_search, 0, :open, :close) AS key_hit',
            'highlight(issue_search, 1, :open, :close) AS summary_hit',
            `snippet(issue_search, 2, :open, :close, '…', :words) AS description_hit`,
            `snippet(issue_search, 3, :open, :close, '…', :words) AS comments_hit`,
          ]
        : []),
      ...(plan.fromComment ? [`${plan.fromComment} AS from_hit`] : []),
      ...(plan.fromActivity ? [`${plan.fromActivity} AS from_act`] : []),
      ...(plan.field
        ? [
            '(SELECT rich_fields FROM issue_details WHERE key = i.key) AS rich_fields',
            '(SELECT field_screen FROM issue_details WHERE key = i.key) AS field_screen',
          ]
        : []),
    ].join(', ');
    const where = [
      ...(plan.match ? ['issue_search MATCH :query'] : []),
      ...plan.where,
    ].join(' AND ');
    // By key (its primary key): `CAST(i.id AS INTEGER) = rowid` has no
    // index and scanned every issue for each match.
    return plan.match
      ? `SELECT ${columns} FROM issue_search
           JOIN issues i ON i.key = issue_search.key
          WHERE ${where}
          ORDER BY bm25(issue_search, 10.0, 5.0, 2.0, 1.0) * (1 + ${WORKED_ON}),
                   i.updated_at DESC
          LIMIT :limit`
      : `SELECT ${columns} FROM issues i
          WHERE ${where}
          ORDER BY i.updated_at DESC
          LIMIT :limit`;
  };

  /** Where a result matched beyond its key and summary, if anywhere. */
  const matchOf = (
    plan: SearchPlan,
    row: SearchRow,
  ): IssueSearchResult['match'] => {
    const field = () => {
      if (!plan.field) return undefined;
      const site = context.richTextFields();
      const screen = parseNames(row.field_screen);
      const values = parseValues(row.rich_fields);
      for (const [id, md] of Object.entries(values)) {
        const name =
          site.find((f) => f.id === id)?.name ?? screen.get(id) ?? id;
        const named =
          plan.field.ids.includes(id) ||
          name.toLowerCase().includes(plan.field.name);
        const lower = md.toLowerCase();
        if (!named || !md.trim()) continue;
        if (!plan.field.words.every((word) => lower.includes(word))) continue;
        const excerpt = excerptOf(md, plan.field.words);
        if (excerpt) return { field: 'field' as const, name, excerpt };
      }
      return undefined;
    };
    const from = () => {
      if (!row.from_hit) return undefined;
      const [author, body = ''] = row.from_hit.split('\u0001');
      const excerpt = excerptOf(body, plan.needles);
      if (!excerpt) return undefined;
      return {
        field: 'comments' as const,
        excerpt: [
          ...(author ? [{ text: author, hit: true }, { text: ': ' }] : []),
          ...excerpt,
        ],
      };
    };
    // No comment by them: what they did last (logged work, a change).
    const activity = () => {
      if (!row.from_act) return undefined;
      const [author, kind, detail = ''] = row.from_act.split('\u0001');
      const what = activityText(kind, detail);
      if (!what) return undefined;
      return {
        field: 'activity' as const,
        excerpt: [
          ...(author ? [{ text: author, hit: true }, { text: ': ' }] : []),
          { text: what },
        ],
      };
    };
    const description = () => {
      const excerpt = row.description_hit && runs(row.description_hit);
      return excerpt ? { field: 'description' as const, excerpt } : undefined;
    };
    const comments = () => {
      const excerpt = row.comments_hit && runs(row.comments_hit);
      return excerpt ? { field: 'comments' as const, excerpt } : undefined;
    };
    // What an operator asked for first, then where the words matched.
    const asked = [
      field,
      ...(plan.scoped.has('comments')
        ? [plan.fromComment ? from : comments]
        : []),
      ...(plan.scoped.has('description') ? [description] : []),
      from,
      activity,
    ];
    for (const find of asked) {
      const found = find();
      if (found) return found;
    }
    // Matched on what the result already shows: no excerpt needed.
    if (plan.scoped.has('summary')) return undefined;
    if (row.key_hit?.includes(OPEN) || row.summary_hit?.includes(OPEN))
      return undefined;
    return description() ?? comments();
  };

  return {
    catchUp,
    search(text, limit) {
      const parsed = parseSearch(text);
      const plan = planSearch(parsed, context);
      if (!plan.match && plan.where.length === 0) return [];
      const typed = text.trim();
      const plain = parsed.terms.every((term) => term.kind === 'text');
      // A draft's key as typed: d1, d-1, D-1 all find D-1 (and D-10…).
      const draft = /^d-?(\d+)$/i.exec(typed);
      const prefix = draft ? `D-${draft[1]}` : typed.replace(/_/g, '\\_');
      const me = context.me()?.id ?? null;
      let keyRows: unknown[] = [];
      if (plain && KEY_NUMBER.test(typed)) {
        keyRows = selectKeyNumber.all({ number: typed, limit, me });
      } else if (plain && (draft || KEY_PREFIX.test(typed))) {
        keyRows = selectKeyPrefix.all({ prefix: `${prefix}%`, limit, me });
      }
      const byKey = (keyRows as IssueFactRow[]).map(toIssue);
      const keys = new Set(byKey.map((issue) => issue.key));
      const rows = rowsOf<SearchRow>(
        statement(sqlOf(plan)).all({
          ...plan.params,
          ...(plan.match
            ? {
                query: plan.match,
                open: OPEN,
                close: CLOSE,
                words: EXCERPT_WORDS,
                me,
              }
            : {}),
          limit,
        }),
      );
      const found = rows
        .filter((row) => !keys.has(row.key))
        .map((row): IssueSearchResult => {
          const issue = toIssue(row);
          const match = matchOf(plan, row);
          return match ? { ...issue, match } : issue;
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
      return rowsOf<IssueFactRow>(finder(words.length).all(params)).map(
        toIssue,
      );
    },
    texts(keys) {
      if (keys.length === 0) return { comments: [], descriptions: [] };
      const list = JSON.stringify(keys);
      const comments = rowsOf<{
        id: string;
        issue_key: string;
        author_id: string | null;
        author_name: string | null;
        author_avatar: string | null;
        body_md: string;
        created_at: number;
      }>(selectTexts.comments.all(list)).map((row): StoredComment => ({
        id: row.id,
        issueKey: row.issue_key,
        ...(row.author_id
          ? {
              author: {
                id: row.author_id,
                name: row.author_name ?? row.author_id,
                ...(row.author_avatar ? { avatarUrl: row.author_avatar } : {}),
              },
            }
          : {}),
        body: row.body_md,
        createdAt: row.created_at,
      }));
      const descriptions = rowsOf<{
        key: string;
        description_md: string;
        updated_at: number;
      }>(selectTexts.descriptions.all(list)).map((row) => ({
        key: row.key,
        text: row.description_md,
        at: row.updated_at,
      }));
      return { comments, descriptions };
    },
    comments(filter) {
      const me = context.me();
      const where: string[] = [];
      const params: Record<string, string | number> = {};
      // Who wrote it: a name from its start or any word's, or `me` (as `by:`).
      const author = filter.author?.trim();
      if (author?.toLowerCase() === 'me') {
        params.authorId = me?.id ?? '';
        where.push(me ? 'c.author_id = :authorId' : '0');
      } else if (author) {
        params.authorStart = `${likeEscaped(author)}%`;
        params.authorWord = `% ${likeEscaped(author)}%`;
        where.push(`(c.author_name LIKE :authorStart ESCAPE '\\'
                     OR c.author_name LIKE :authorWord ESCAPE '\\')`);
      }
      // Who it names: `@Name` in its text, or `me` by id too (as `mentions:`).
      const mentioned = filter.mentions?.trim();
      if (mentioned) {
        const mine = mentioned.toLowerCase() === 'me';
        if (mine && !me) where.push('0');
        else {
          params.mentioned = `%@${likeEscaped(mine && me ? me.name : mentioned)}%`;
          if (mine && me) params.mentionedId = `"id":"${me.id}"`;
          where.push(
            `(c.body_md LIKE :mentioned ESCAPE '\\'${mine && me ? ' OR instr(c.body_adf, :mentionedId) > 0' : ''})`,
          );
        }
      }
      if (filter.epic) {
        params.epic = filter.epic.trim().toUpperCase();
        where.push('(i.epic_key = :epic OR i.key = :epic)');
      }
      if (filter.project) {
        params.project = filter.project.trim().toUpperCase();
        where.push('i.project_key = :project');
      }
      if (filter.since !== undefined) {
        params.since = filter.since;
        where.push('c.created_at >= :since');
      }
      const limit = Math.min(filter.limit ?? COMMENTS_DEFAULT, COMMENTS_MAX);
      params.limit = limit + 1;
      const rows = rowsOf<FoundCommentRow>(
        db
          .prepare(
            `SELECT c.issue_key, i.summary, c.id, c.author_id, c.author_name,
                    c.body_md, c.body_adf, c.created_at, c.updated_at
               FROM issue_comments c JOIN issues i ON i.key = c.issue_key
              ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
              ORDER BY c.created_at DESC
              LIMIT :limit`,
          )
          .all(params),
      );
      return {
        more: rows.length > limit,
        comments: rows.slice(0, limit).map((row) => ({
          issueKey: row.issue_key,
          issueSummary: row.summary,
          id: row.id,
          ...(row.author_id
            ? {
                author: {
                  id: row.author_id,
                  name: row.author_name ?? row.author_id,
                },
              }
            : {}),
          mentions: adfMentionedPeople(parsedAdf(row.body_adf)),
          body: row.body_md,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        })),
      };
    },
  };
}

/** A field screen's names by id (`[{ id, name }]`). */
function parseNames(json: string | null | undefined): Map<string, string> {
  try {
    const parsed = JSON.parse(json ?? '[]') as {
      id?: unknown;
      name?: unknown;
    }[];
    return new Map(
      parsed.flatMap((field) =>
        typeof field.id === 'string' && typeof field.name === 'string'
          ? [[field.id, field.name] as const]
          : [],
      ),
    );
  } catch {
    return new Map();
  }
}

/** Rich-text field values' Markdown by id (`{ id: { md } }`). */
function parseValues(json: string | null | undefined): Record<string, string> {
  try {
    const parsed = JSON.parse(json ?? '{}') as Record<string, { md?: unknown }>;
    return Object.fromEntries(
      Object.entries(parsed).flatMap(([id, value]) =>
        typeof value?.md === 'string' ? [[id, value.md]] : [],
      ),
    );
  } catch {
    return {};
  }
}
