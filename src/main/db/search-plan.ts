// A parsed issue search (shared/issue-search.ts) as SQL over `issues i`
// (docs/data-layer.md › Search): the FTS5 expression for its words, one
// WHERE clause per operator, and what the excerpt should show.

import type { SQLInputValue } from 'node:sqlite';
import {
  HAS_VALUES,
  IS_VALUES,
  pickValue,
  searchTimeRange,
  type ParsedSearch,
  type SearchOperatorName,
  type TimeRange,
} from '../../shared/issue-search';
import type { RichTextField } from '../../shared/rich-fields';

/** What a search needs to know beyond the query. */
export interface SearchContext {
  /** The signed-in user, for `me`. */
  me(): { id: string; name: string } | null;
  /** The site's rich-text fields, for `field:` by name. */
  richTextFields(): RichTextField[];
  now(): number;
}

export interface SearchPlan {
  /** The FTS5 expression every result matches; null when no words must. */
  match: string | null;
  /** Clauses over `issues i`, all of which hold. */
  where: string[];
  params: Record<string, SQLInputValue>;
  /** Whether any clause reads `issue_search` (it must be caught up). */
  fts: boolean;
  /** Columns an operator scoped words to, for the excerpt. */
  scoped: Set<'summary' | 'description' | 'comments'>;
  /** `field:`: the field ids it names and the words looked for in them. */
  field: { ids: string[]; name: string; words: string[] } | null;
  /**
   * `from:` or `by:` (and `comment:` with it): a column naming that person's newest
   * matching comment, "Author\u0001body", for the excerpt.
   */
  fromComment: string | null;
  /**
   * `from:` alone: a column naming what that person did last on it, for
   * when they never commented: "Name\u0001worklog\u0001seconds" or
   * "Name\u0001<event type>\u0001<event payload JSON>".
   */
  fromActivity: string | null;
  /** Words to mark in excerpts built here (field, from). */
  needles: string[];
}

/** FTS5 column of each text operator. */
const COLUMNS = {
  summary: 'summary',
  description: 'description',
  comment: 'comments',
} as const satisfies Partial<Record<SearchOperatorName, string>>;

export const HAS_TEXT = /[\p{L}\p{N}]/u;
/** `_` and `%` are LIKE wildcards; values may hold them. */
export const like = (value: string) => value.replace(/[\\%_]/g, '\\$&');
/** Text as one FTS5 string: its words in this order. */
export const ftsString = (text: string) => `"${text.replace(/"/g, '""')}"`;
const KEYISH = /^[A-Za-z][A-Za-z0-9_]*-\d*$/;

/** Local `YYYY-MM-DD` of a time, as Jira writes due dates. */
function day(time: number): string {
  const date = new Date(time);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function planSearch(
  parsed: ParsedSearch,
  context: SearchContext,
): SearchPlan {
  const { params, param } = sqlParams();
  const me = context.me();
  const where: string[] = [];
  const positive: string[] = [];
  const scoped = new Set<'summary' | 'description' | 'comments'>();
  let fts = false;

  const { terms } = parsed;
  const last = terms.at(-1);
  const fieldTerms = terms.filter(
    (term) => term.kind === 'operator' && term.name === 'field' && term.value,
  );
  // With `field:`, the plain words are looked for in that field.
  const fieldWords = fieldTerms.length
    ? terms.flatMap((term) =>
        term.kind === 'text' && !term.negated && HAS_TEXT.test(term.text)
          ? [term.text.toLowerCase()]
          : [],
      )
    : [];
  const commentWords = terms.flatMap((term) =>
    term.kind === 'operator' &&
    term.name === 'comment' &&
    !term.negated &&
    HAS_TEXT.test(term.value)
      ? [term.value.toLowerCase()]
      : [],
  );

  const clause = operatorSql(context, param);
  const { person } = sqlHelpers(param, me, 'prefix');

  for (const term of terms) {
    const prefix = parsed.typing && term === last && !term.negated ? '*' : '';
    if (term.kind === 'text') {
      if (!HAS_TEXT.test(term.text)) continue;
      if (fieldTerms.length && !term.negated) continue;
      const expression = `${ftsString(term.text)}${prefix}`;
      if (term.negated) {
        where.push(
          `CAST(i.id AS INTEGER) NOT IN (SELECT rowid FROM issue_search WHERE issue_search MATCH ${param(expression)})`,
        );
        fts = true;
      } else {
        positive.push(expression);
      }
      continue;
    }
    if (!term.value) continue;
    if (term.name in COLUMNS) {
      if (!HAS_TEXT.test(term.value)) continue;
      const column = COLUMNS[term.name as keyof typeof COLUMNS];
      const expression = `${column} : ${ftsString(term.value)}${prefix}`;
      if (term.negated) {
        where.push(
          `CAST(i.id AS INTEGER) NOT IN (SELECT rowid FROM issue_search WHERE issue_search MATCH ${param(expression)})`,
        );
        fts = true;
      } else {
        positive.push(expression);
        scoped.add(column);
      }
      continue;
    }
    if (term.name === 'field') {
      const ids = fieldIds(context.richTextFields(), term.value);
      const has = fieldClause(ids, term.value, fieldWords, param);
      where.push(term.negated ? `NOT (${has})` : has);
      continue;
    }
    const sql = clause(term.name, term.value);
    if (sql === null) continue;
    // A field Jira left out is no match, and so negated it matches.
    where.push(term.negated ? `NOT coalesce((${sql}), 0)` : sql);
  }

  // `by:` or `from:` (with `comment:`, one comment by them holding
  // the words): their newest such comment for the excerpt. Only `from:`
  // falls back to what else they did.
  const byPerson = (name: SearchOperatorName) =>
    terms.find(
      (term) => term.kind === 'operator' && term.name === name && !term.negated,
    );
  const by = byPerson('by');
  const from = by ?? byPerson('from');
  let fromComment: string | null = null;
  let fromActivity: string | null = null;
  if (from?.kind === 'operator' && from.value) {
    const words = commentWords
      .map((word) => ` AND instr(lower(c.body_md), ${param(word)}) > 0`)
      .join('');
    const who = person('c.author_id', 'c.author_name', from.value);
    const newest = `SELECT coalesce(c.author_name, '') || char(1) || c.body_md
                      FROM issue_comments c
                     WHERE c.issue_key = i.key AND ${who}${words}
                     ORDER BY c.created_at DESC LIMIT 1`;
    if (words) where.push(`EXISTS (${newest})`);
    fromComment = `(${newest})`;
    // Matched by their work log or a change instead: the newest of those.
    if (!words && !by) {
      const logged = person('w.author_id', 'w.author_name', from.value);
      const acted = person('e.actor_id', 'e.actor_name', from.value);
      fromActivity = `(SELECT name || char(1) || kind || char(1) || detail FROM (
          SELECT coalesce(w.author_name, '') AS name, 'worklog' AS kind,
                 w.seconds AS detail, w.started_at AS at
            FROM issue_worklogs w WHERE w.issue_key = i.key AND ${logged}
          UNION ALL
          SELECT coalesce(e.actor_name, ''), e.type, e.payload, e.at
            FROM inbox_events e WHERE e.issue_key = i.key AND ${acted}
        ) ORDER BY at DESC LIMIT 1)`;
    }
  }

  const first = fieldTerms[0];
  return {
    match: positive.length ? positive.join(' ') : null,
    where,
    params,
    fts: fts || positive.length > 0,
    scoped,
    field:
      first?.kind === 'operator' && !first.negated
        ? {
            ids: fieldIds(context.richTextFields(), first.value),
            name: first.value.toLowerCase(),
            words: fieldWords,
          }
        : null,
    fromComment,
    fromActivity,
    needles: [...fieldWords, ...commentWords],
  };
}

/** Names a value as a statement parameter (`:p3`). */
export type Param = (value: SQLInputValue) => string;

/** A plan's parameters, and how to add one. */
export function sqlParams(): {
  params: Record<string, SQLInputValue>;
  param: Param;
} {
  const params: Record<string, SQLInputValue> = {};
  let counter = 0;
  const param = (value: SQLInputValue) => {
    const name = `p${counter++}`;
    params[name] = value;
    return `:${name}`;
  };
  return { params, param };
}

/**
 * How a name matches: `prefix` as search operators read it (`status:in`
 * finds In progress, `from:pop` Ana Pop), `exact` as JQL does (the whole
 * name, any case; a person by account id or full name).
 */
export type NameMatch = 'prefix' | 'exact';

/** The SQL pieces operators are made of, over `issues i`. */
export function sqlHelpers(
  param: Param,
  me: { id: string; name: string } | null,
  match: NameMatch,
) {
  const exact = match === 'exact';
  /** Someone by `me`, or by a name that a word of theirs starts with. */
  const person = (idColumn: string, nameColumn: string, value: string) => {
    if (value.toLowerCase() === 'me') {
      return me ? `${idColumn} = ${param(me.id)}` : '0';
    }
    if (exact) {
      const named = param(value);
      return `(${idColumn} = ${named} OR ${nameColumn} = ${named} COLLATE NOCASE)`;
    }
    const start = param(`${like(value)}%`);
    const word = param(`% ${like(value)}%`);
    return `(${nameColumn} LIKE ${start} ESCAPE '\\' OR ${nameColumn} LIKE ${word} ESCAPE '\\')`;
  };
  /** A name from its start, or (exact) the whole of it. */
  const startsWith = (column: string, value: string) =>
    exact
      ? `${column} = ${param(value)} COLLATE NOCASE`
      : `${column} LIKE ${param(`${like(value)}%`)} ESCAPE '\\'`;
  const contains = (column: string, value: string) =>
    exact
      ? `${column} = ${param(value)} COLLATE NOCASE`
      : `${column} LIKE ${param(`%${like(value)}%`)} ESCAPE '\\'`;
  /** One of a list in the payload (labels, components), or of its names. */
  const inRaw = (path: string, value: string) => {
    const item = `(CASE j.type WHEN 'object' THEN json_extract(j.value, '$.name')
                                 ELSE j.value END)`;
    return `EXISTS (SELECT 1 FROM json_each(i.raw, '${path}') j
              WHERE ${
                exact
                  ? `${item} = ${param(value)} COLLATE NOCASE`
                  : `${item} LIKE ${param(`${like(value)}%`)} ESCAPE '\\'`
              })`;
  };
  const rawCount = (path: string) =>
    `coalesce(json_array_length(i.raw, '${path}'), 0) > 0`;
  const exists = (table: string, column = 'issue_key', more = '') =>
    `EXISTS (SELECT 1 FROM ${table} x WHERE x.${column} = i.key${more})`;
  /** A time column within a range. */
  const within = (column: string, range: TimeRange) =>
    [
      range.after !== undefined && `${column} >= ${param(range.after)}`,
      range.before !== undefined && `${column} < ${param(range.before)}`,
    ]
      .filter(Boolean)
      .join(' AND ') || '1';
  /** A `YYYY-MM-DD…` text column within a range, by day. */
  const withinDays = (column: string, range: TimeRange) =>
    [
      `${column} IS NOT NULL`,
      range.after !== undefined &&
        `substr(${column}, 1, 10) >= ${param(day(range.after))}`,
      range.before !== undefined &&
        `substr(${column}, 1, 10) <= ${param(day(range.before - 1))}`,
    ]
      .filter(Boolean)
      .join(' AND ');
  return {
    person,
    startsWith,
    contains,
    inRaw,
    rawCount,
    exists,
    within,
    withinDays,
  };
}

/** Where each field an operator reads is, in an `issues i` row. */
export const ISSUE_SQL = {
  reporterId: `json_extract(i.raw, '$.fields.reporter.accountId')`,
  personName: (field: 'assignee' | 'reporter') =>
    `json_extract(i.raw, '$.fields.${field}.displayName')`,
  priority: `json_extract(i.raw, '$.fields.priority.name')`,
  duedate: `json_extract(i.raw, '$.fields.duedate')`,
  resolutiondate: `json_extract(i.raw, '$.fields.resolutiondate')`,
  watching: `json_extract(i.raw, '$.fields.watches.isWatching')`,
  projectName: `json_extract(i.raw, '$.fields.project.name')`,
  labels: '$.fields.labels',
  components: '$.fields.components',
  fixVersions: '$.fields.fixVersions',
} as const;

/**
 * Each operator's clause (but the words, `field:` and dates' text, which
 * `planSearch` reads itself): `planSearch` matches names from their start,
 * JQL (`planJql`) the whole name. Null to ignore one (nothing typed yet).
 */
export function operatorSql(
  context: SearchContext,
  param: Param,
  match: NameMatch = 'prefix',
): (name: SearchOperatorName, value: string) => string | null {
  const me = context.me();
  const exact = match === 'exact';
  const {
    person,
    startsWith,
    contains,
    inRaw,
    rawCount,
    exists,
    within,
    withinDays,
  } = sqlHelpers(param, me, match);
  return (name, value) => {
    switch (name) {
      case 'summary':
      case 'description':
      case 'comment':
      case 'field':
        return null; // Handled with the words.
      case 'from': {
        const comment = person('x.author_id', 'x.author_name', value);
        const worklog = person('x.author_id', 'x.author_name', value);
        const event = person('x.actor_id', 'x.actor_name', value);
        return `(${exists('issue_comments', 'issue_key', ` AND ${comment}`)}
                 OR ${exists('issue_worklogs', 'issue_key', ` AND ${worklog}`)}
                 OR ${exists('inbox_events', 'issue_key', ` AND ${event}`)})`;
      }
      case 'by':
        return exists(
          'issue_comments',
          'issue_key',
          ` AND ${person('x.author_id', 'x.author_name', value)}`,
        );
      case 'mentions': {
        const mine = value.toLowerCase() === 'me';
        if (mine && !me) return '0';
        const at = param(`%@${like(mine && me ? me.name : value)}%`);
        const id = mine && me ? param(`"id":"${me.id}"`) : null;
        const mentioned = (text: string, adf: string) =>
          `(${text} LIKE ${at} ESCAPE '\\'${id ? ` OR instr(${adf}, ${id}) > 0` : ''})`;
        return `(${exists('issue_comments', 'issue_key', ` AND ${mentioned('x.body_md', 'x.body_adf')}`)}
                 OR ${exists('issue_details', 'key', ` AND ${mentioned('x.description_md', 'x.description_adf')}`)})`;
      }
      case 'assignee':
      case 'reporter': {
        const lower = value.toLowerCase();
        const id = name === 'assignee' ? 'i.assignee_id' : ISSUE_SQL.reporterId;
        if (!exact && (lower === 'none' || lower === 'unassigned'))
          return `${id} IS NULL`;
        return person(id, ISSUE_SQL.personName(name), value);
      }
      case 'status':
        // JQL names a status by its id too (`status = 10001`).
        return exact
          ? `(${startsWith('i.status_name', value)} OR i.status_id = ${param(value)})`
          : startsWith('i.status_name', value);
      case 'project':
        // JQL names a project by its key or its name.
        return exact
          ? `(${startsWith('i.project_key', value)} OR ${startsWith(ISSUE_SQL.projectName, value)})`
          : startsWith('i.project_key', value);
      case 'type':
        return startsWith('i.issue_type', value);
      case 'priority':
        return startsWith(ISSUE_SQL.priority, value);
      case 'label':
        return inRaw(ISSUE_SQL.labels, value);
      case 'component':
        return inRaw(ISSUE_SQL.components, value);
      case 'version':
        return inRaw(ISSUE_SQL.fixVersions, value);
      case 'epic':
        // An epic by its key, or (JQL's `"Epic Link" = "Supplier portal"`) its title.
        if (exact)
          return `(${startsWith('i.epic_key', value)} OR ${contains('i.epic_summary', value)})`;
        return KEYISH.test(value)
          ? startsWith('i.epic_key', value)
          : contains('i.epic_summary', value);
      case 'parent':
        return `(${startsWith('i.parent_key', value)} OR ${startsWith('i.epic_key', value)})`;
      case 'is':
        switch (pickValue(IS_VALUES, value)) {
          case 'open':
            return `i.status_category <> 'done'`;
          case 'done':
            return `i.status_category = 'done'`;
          case 'todo':
            return `i.status_category = 'new'`;
          case 'inprogress':
            return `i.status_category = 'indeterminate'`;
          case 'mine':
            return me ? `i.assignee_id = ${param(me.id)}` : '0';
          case 'unassigned':
            return 'i.assignee_id IS NULL';
          case 'watching':
            return `json_extract(i.raw, '$.fields.watches.isWatching') = 1`;
          default:
            return '0';
        }
      case 'has':
        switch (pickValue(HAS_VALUES, value)) {
          case 'attachment':
            return exists('issue_attachments');
          case 'comment':
            return exists('issue_comments');
          case 'description':
            return exists(
              'issue_details',
              'key',
              ` AND x.description_md <> ''`,
            );
          case 'assignee':
            return 'i.assignee_id IS NOT NULL';
          case 'epic':
            return 'i.epic_key IS NOT NULL';
          case 'parent':
            return 'i.parent_key IS NOT NULL';
          case 'label':
            return rawCount('$.fields.labels');
          case 'due':
            return `json_extract(i.raw, '$.fields.duedate') IS NOT NULL`;
          case 'link':
            return `(${rawCount('$.fields.issuelinks')}
                     OR ${exists('issue_remote_links')}
                     OR ${exists('issue_local_links')})`;
          case 'subtask':
            return rawCount('$.fields.subtasks');
          case 'worklog':
            return exists('issue_worklogs');
          default:
            return '0';
        }
      case 'updated':
      case 'created':
      case 'due':
      case 'resolved': {
        const range = searchTimeRange(value, context.now());
        if (!range) return null;
        if (name === 'updated') return within('i.updated_at', range);
        if (name === 'created') return within('i.created_at', range);
        return withinDays(
          `json_extract(i.raw, '$.fields.${name === 'due' ? 'duedate' : 'resolutiondate'}')`,
          range,
        );
      }
    }
  };
}

/** The site's rich-text fields whose name holds `name`. */
export function fieldIds(fields: RichTextField[], name: string): string[] {
  const lower = name.toLowerCase();
  return fields
    .filter((field) => field.name.toLowerCase().includes(lower))
    .map((field) => field.id);
}

/**
 * The issue has a rich-text field named like `name` (by the site's fields,
 * else by its own edit screen) holding every word, or any text without.
 */
export function fieldClause(
  ids: string[],
  name: string,
  words: string[],
  param: (value: SQLInputValue) => string,
): string {
  const md = `json_extract(f.value, '$.md')`;
  const named = `(f.key IN (SELECT value FROM json_each(${param(JSON.stringify(ids))}))
     OR f.key IN (SELECT json_extract(s.value, '$.id')
                    FROM json_each(coalesce(d.field_screen, '[]')) s
                   WHERE json_extract(s.value, '$.name')
                         LIKE ${param(`%${like(name)}%`)} ESCAPE '\\'))`;
  const holds = words.length
    ? words
        .map((word) => `instr(lower(${md}), ${param(word)}) > 0`)
        .join(' AND ')
    : `${md} <> ''`;
  return `EXISTS (SELECT 1 FROM issue_details d, json_each(d.rich_fields) f
                  WHERE d.key = i.key AND ${named} AND ${holds})`;
}
