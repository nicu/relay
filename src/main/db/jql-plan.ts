// JQL (shared/jql) as SQL over `issues i` (docs/data-layer.md › JQL): each
// clause the same SQL a search operator makes (`operatorSql`, matching
// whole names as JQL does), combined with AND, OR and NOT, and its ORDER BY.
// A clause the local copy can't answer (history, a field Relay doesn't
// keep, a function only Jira knows) is `unsupported`: it holds wherever
// that keeps the issue in, so the local answer is everything that may
// match, and the caller asks Jira for the rest.

import type { SQLInputValue } from 'node:sqlite';
import {
  HISTORY_OPERATORS,
  JIRA_ONLY_FIELDS,
  jqlDay,
  jqlField,
  jqlMoment,
  jqlStatusCategory,
  jqlText,
  isMidnight,
  type JqlClause,
  type JqlClock,
  type JqlError,
  type JqlFieldSpec,
  type JqlNode,
  type JqlOperator,
  type JqlQuery,
  type JqlSort,
  type JqlUnsupported,
  type JqlValue,
} from '../../shared/jql';
import type { HAS_VALUES } from '../../shared/issue-search';
import {
  fieldClause,
  fieldIds,
  ftsString,
  HAS_TEXT,
  ISSUE_SQL,
  operatorSql,
  sqlHelpers,
  sqlParams,
  type SearchContext,
} from './search-plan';

/** The site's custom fields JQL may name, once looked up. */
export interface JqlSite {
  sprint: string | null;
  points: string[];
  startDate: string | null;
  /** Every custom field, for `cf[10016]` and names. */
  custom: { id: string; name: string }[];
  /** Priority names, highest first (`priority > Low`, ORDER BY priority). */
  priorities: string[];
  /** The first day of the week, 0 = Sunday (startOfWeek()). */
  weekStartsOn: number;
}

/** What JQL needs beyond a search: the site's fields. */
export interface JqlContext extends SearchContext {
  site?(): JqlSite;
}

export type JqlPlan =
  | {
      ok: true;
      /** One clause over `issues i`: '1' when the query has none. */
      where: string;
      params: Record<string, SQLInputValue>;
      orderBy: string;
      /** Whether it reads `issue_search` (it must be caught up first). */
      fts: boolean;
      unsupported: JqlUnsupported[];
    }
  | { ok: false; error: JqlError };

const NO_SITE: JqlSite = {
  sprint: null,
  points: [],
  startDate: null,
  custom: [],
  priorities: [],
  weekStartsOn: 1,
};

/** A value the planner refuses outright (as Jira would), where it is. */
class PlanError extends Error {
  constructor(
    message: string,
    readonly at: { start: number; end: number },
  ) {
    super(message);
  }
}

/** A clause Jira must answer, and why. */
class Unanswerable extends Error {}

type HasValue = (typeof HAS_VALUES)[number];

/** The `has:` value saying a field is set, where one does. */
const HAS: Partial<Record<JqlFieldSpec['id'], HasValue>> = {
  assignee: 'assignee',
  epic: 'epic',
  labels: 'label',
  due: 'due',
  attachments: 'attachment',
  description: 'description',
  comment: 'comment',
};

/** Search operators by field, for the fields that compare by name. */
const OPERATOR_OF: Partial<
  Record<JqlFieldSpec['id'], Parameters<ReturnType<typeof operatorSql>>[0]>
> = {
  project: 'project',
  status: 'status',
  issuetype: 'type',
  priority: 'priority',
  labels: 'label',
  component: 'component',
  fixVersion: 'version',
  parent: 'parent',
  epic: 'epic',
  assignee: 'assignee',
  reporter: 'reporter',
};

/** FTS5 columns of the text fields; `text` is every one. */
const TEXT_COLUMNS: Partial<Record<JqlFieldSpec['id'], string | null>> = {
  summary: 'summary',
  description: 'description',
  comment: 'comments',
  text: null,
};

/** An ISO time (Jira's `…+0200` too) as epoch ms. */
const isoEpoch = (column: string) =>
  `CAST(round((julianday(CASE WHEN ${column} GLOB '*[+-][0-9][0-9][0-9][0-9]'
     THEN substr(${column}, 1, length(${column}) - 2) || ':' || substr(${column}, -2)
     ELSE ${column} END) - 2440587.5) * 86400000) AS INTEGER)`;

const KEY = /^([A-Za-z][A-Za-z0-9_]*)-(\d+)$/;

/**
 * Compiles a parsed query (`parseJql(text)`) to SQL. `text` is the query
 * as written, for naming the clauses it can't answer.
 */
export function planJql(
  text: string,
  query: JqlQuery,
  context: JqlContext,
): JqlPlan {
  const { params, param } = sqlParams();
  const site = context.site?.() ?? NO_SITE;
  const me = context.me();
  const clock: JqlClock = {
    now: context.now(),
    weekStartsOn: site.weekStartsOn,
  };
  const operator = operatorSql(context, param, 'exact');
  const helpers = sqlHelpers(param, me, 'exact');
  const unsupported: JqlUnsupported[] = [];
  let fts = false;

  const skip = (span: { start: number; end: number }, reason: string) =>
    unsupported.push({
      clause: jqlText(text, span),
      reason,
      start: span.start,
      end: span.end,
    });

  /** A node; under an odd number of NOTs, `negated`. */
  const compile = (node: JqlNode, negated: boolean): string => {
    if (node.kind === 'not') return `NOT (${compile(node.item, !negated)})`;
    if (node.kind !== 'clause') {
      const joiner = node.kind === 'and' ? ' AND ' : ' OR ';
      return `(${node.items.map((item) => compile(item, negated)).join(joiner)})`;
    }
    try {
      // A field Jira left out is no match, so NOT of it is one.
      return `coalesce((${clauseSql(node)}), 0)`;
    } catch (error) {
      if (!(error instanceof Unanswerable)) throw error;
      skip(node.span, error.message);
      // Whatever keeps the issue in: everything that may match shows.
      return negated ? '0' : '1';
    }
  };

  const clauseSql = (clause: JqlClause): string => {
    if (HISTORY_OPERATORS.has(clause.operator)) {
      throw new Unanswerable(
        `Relay keeps no history, so ${clause.operator.toUpperCase()} is Jira’s to answer`,
      );
    }
    const spec = fieldOf(clause.field);
    const value = clause.value;
    if (!value) throw new Unanswerable('Jira answers it');
    checkFunctions(value, spec);
    if (spec.id === 'custom') return customSql(spec, clause, value);
    return knownSql(spec.spec, clause.operator, value);
  };

  /** The field a clause names: Relay's, a custom field it keeps, or neither. */
  const fieldOf = (
    name: string,
  ):
    | { id: 'known'; spec: JqlFieldSpec }
    | { id: 'custom'; fieldId: string; name: string } => {
    const lower = name.trim().toLowerCase();
    const cf = /^cf\[(\d+)\]$/.exec(lower);
    const custom = cf
      ? site.custom.find((field) => field.id === `customfield_${cf[1]}`)
      : site.custom.find((field) => field.name.toLowerCase() === lower);
    const fieldId = cf ? `customfield_${cf[1]}` : custom?.id;
    // The site's own sprint, points and start date are Relay's fields.
    if (fieldId && fieldId === site.sprint)
      return { id: 'known', spec: jqlField('sprint')! };
    if (fieldId && site.points.includes(fieldId))
      return { id: 'known', spec: jqlField('story points')! };
    if (fieldId && fieldId === site.startDate)
      return { id: 'known', spec: jqlField('start date')! };
    const spec = cf ? undefined : jqlField(name);
    if (spec) return { id: 'known', spec };
    if (fieldId) return { id: 'custom', fieldId, name: custom?.name ?? name };
    if (JIRA_ONLY_FIELDS.has(lower.replace(/\s+/g, ''))) {
      throw new Unanswerable(`Relay doesn’t keep ${name}`);
    }
    throw new Unanswerable(`“${name}” isn’t a field Relay keeps`);
  };

  /** Functions only Jira knows make the clause Jira's. */
  const checkFunctions = (
    value: JqlValue,
    field: ReturnType<typeof fieldOf>,
  ) => {
    if (value.kind === 'list') {
      value.items.forEach((item) => checkFunctions(item, field));
      return;
    }
    if (value.kind !== 'function') return;
    const name = value.name.toLowerCase();
    if (name === 'currentuser') return;
    if (jqlMoment(value, clock)) return;
    const type = field.id === 'known' ? field.spec.type : null;
    if (
      type === 'sprint' &&
      ['opensprints', 'closedsprints', 'futuresprints'].includes(name)
    )
      return;
    if (type === 'key' && name === 'watchedissues') return;
    if (name === 'membersof') {
      throw new Unanswerable(
        'Relay doesn’t keep groups: membersOf() is Jira’s',
      );
    }
    if (name === 'issuehistory') {
      throw new Unanswerable(
        'Relay doesn’t keep what you viewed in Jira: issueHistory() is Jira’s',
      );
    }
    throw new Unanswerable(`${value.name}() is Jira’s to answer`);
  };

  /** A custom field Relay doesn't model: only rich text, by its words. */
  const customSql = (
    field: { fieldId: string; name: string },
    clause: JqlClause,
    value: JqlValue,
  ) => {
    const rich = context
      .richTextFields()
      .some((rich) => rich.id === field.fieldId);
    if (!rich) {
      throw new Unanswerable(`Relay doesn’t keep ${field.name}`);
    }
    const ids = fieldIds(context.richTextFields(), field.name);
    const name = field.name;
    if (clause.operator === 'is' || clause.operator === 'is not') {
      const has = fieldClause(ids, name, [], param);
      return clause.operator === 'is' ? `NOT ${has}` : has;
    }
    if (clause.operator !== '~' && clause.operator !== '!~') {
      throw new Unanswerable(`Relay matches ${name} by its words only`);
    }
    const words = textOf(value)
      .toLowerCase()
      .split(/\s+/)
      .map((word) => word.replace(/[*?"]/g, ''))
      .filter((word) => HAS_TEXT.test(word));
    const has = fieldClause(ids, name, words, param);
    return clause.operator === '~' ? has : `NOT ${has}`;
  };

  /** A value's text: a word, a string, or `me` for currentUser(). */
  const textOf = (value: JqlValue): string => {
    if (value.kind === 'text') return value.text;
    if (value.kind === 'function' && value.name.toLowerCase() === 'currentuser')
      return 'me';
    throw new Unanswerable('Jira answers it');
  };

  const values = (value: JqlValue): JqlValue[] =>
    value.kind === 'list' ? value.items : [value];

  /**
   * `=`, `!=`, IN and NOT IN from one value's test and the field's
   * emptiness: like Jira, `!=` and NOT IN never match an empty field.
   */
  const equality = (
    op: JqlOperator,
    value: JqlValue,
    one: (value: JqlValue) => string,
    empty: string,
  ) => {
    const any = values(value)
      .map((item) => (item.kind === 'empty' ? empty : one(item)))
      .join(' OR ');
    if (op === '=' || op === 'in') return `(${any})`;
    return `(NOT (${empty}) AND NOT coalesce((${any}), 0))`;
  };

  /** A moment, or an error pointing at what isn't one. */
  const momentOf = (value: JqlValue) => {
    const moment = jqlMoment(value, clock);
    if (!moment) {
      throw new PlanError(
        `“${jqlText(text, value.span)}” isn’t a date: try "2026-10-21", -7d or startOfDay().`,
        value.span,
      );
    }
    return moment;
  };

  /** A moment column against a value. */
  const compareTime = (column: string, op: JqlOperator, value: JqlValue) => {
    const sql = (op: JqlOperator, item: JqlValue) => {
      const { at } = momentOf(item);
      const sign = op === 'in' || op === 'not in' ? '=' : op;
      return `${column} ${sign === '!=' ? '<>' : sign} ${param(at)}`;
    };
    if (op === 'in' || op === 'not in' || op === '=' || op === '!=') {
      return equality(op, value, (item) => sql('=', item), `${column} IS NULL`);
    }
    return `(${column} IS NOT NULL AND ${sql(op, value)})`;
  };

  /**
   * A `YYYY-MM-DD` column against a value, as Jira compares a date with a
   * moment: the day's midnight (`due < now()` holds today's).
   */
  const compareDay = (column: string, op: JqlOperator, value: JqlValue) => {
    const day = `substr(${column}, 1, 10)`;
    const one = (op: JqlOperator, item: JqlValue) => {
      const { at } = momentOf(item);
      const exact = isMidnight(at);
      const on = param(jqlDay(at));
      switch (op) {
        case '<':
          return `${day} ${exact ? '<' : '<='} ${on}`;
        case '<=':
          return `${day} <= ${on}`;
        case '>':
          return `${day} > ${on}`;
        case '>=':
          return `${day} ${exact ? '>=' : '>'} ${on}`;
        default:
          return exact ? `${day} = ${on}` : '0';
      }
    };
    if (op === 'in' || op === 'not in' || op === '=' || op === '!=') {
      return equality(op, value, (item) => one('=', item), `${column} IS NULL`);
    }
    return `(${column} IS NOT NULL AND ${one(op, value)})`;
  };

  /** A number column against a value. */
  const compareNumber = (column: string, op: JqlOperator, value: JqlValue) => {
    const number = (item: JqlValue) => {
      const read = item.kind === 'text' ? Number(item.text) : Number.NaN;
      if (!Number.isFinite(read)) {
        throw new PlanError(
          `“${jqlText(text, item.span)}” isn’t a number.`,
          item.span,
        );
      }
      return param(read);
    };
    if (op === 'in' || op === 'not in' || op === '=' || op === '!=') {
      return equality(
        op,
        value,
        (item) => `${column} = ${number(item)}`,
        `${column} IS NULL`,
      );
    }
    return `(${column} IS NOT NULL AND ${column} ${op} ${number(value)})`;
  };

  /** A priority's rank, highest first, from the site's priorities. */
  const priorityRank = () => {
    if (site.priorities.length === 0) {
      throw new Unanswerable('Relay doesn’t know this site’s priorities yet');
    }
    const cases = site.priorities
      .map((name, rank) => `WHEN ${param(name.toLowerCase())} THEN ${rank}`)
      .join(' ');
    return `(CASE lower(${ISSUE_SQL.priority}) ${cases} END)`;
  };

  const customPath = (id: string) => `json_extract(i.raw, '$.fields.${id}')`;

  const knownSql = (
    spec: JqlFieldSpec,
    op: JqlOperator,
    value: JqlValue,
  ): string => {
    const emptiness = (empty: string) =>
      op === 'is' ? empty : op === 'is not' ? `NOT (${empty})` : null;
    const has = HAS[spec.id];
    const isEmpty = has ? `NOT ${operator('has', has) ?? '0'}` : null;

    switch (spec.type) {
      case 'text': {
        if (op === 'is' || op === 'is not') {
          if (spec.id === 'summary') return op === 'is' ? '0' : '1';
          if (!isEmpty) throw new Unanswerable('Jira answers it');
          return emptiness(isEmpty)!;
        }
        const column = TEXT_COLUMNS[spec.id] ?? null;
        const expression = ftsQuery(textOf(value), column);
        if (!expression) return op === '~' ? '0' : '1';
        fts = true;
        const inIndex = `CAST(i.id AS INTEGER) IN (SELECT rowid FROM issue_search WHERE issue_search MATCH ${param(expression)})`;
        return op === '~' ? inIndex : `NOT ${inIndex}`;
      }
      case 'key':
      case 'id': {
        if (value.kind === 'function') {
          // issue in watchedIssues()
          const watching = `${ISSUE_SQL.watching} = 1`;
          return op === 'in' ? watching : `NOT coalesce(${watching}, 0)`;
        }
        if (spec.type === 'id') {
          return equality(
            op,
            value,
            (item) => `i.id = ${param(textOf(item))}`,
            '0',
          );
        }
        if (op === '>' || op === '>=' || op === '<' || op === '<=') {
          const key = KEY.exec(textOf(value));
          if (!key) {
            throw new PlanError(
              `“${jqlText(text, value.span)}” isn’t an issue key.`,
              value.span,
            );
          }
          return `(i.project_key = ${param(key[1].toUpperCase())}
                   AND CAST(substr(i.key, length(i.project_key) + 2) AS INTEGER) ${op} ${param(Number(key[2]))})`;
        }
        return equality(
          op,
          value,
          (item) => `i.key = ${param(textOf(item).toUpperCase())}`,
          '0',
        );
      }
      case 'date': {
        const column =
          spec.id === 'created'
            ? 'i.created_at'
            : spec.id === 'updated'
              ? 'i.updated_at'
              : isoEpoch(ISSUE_SQL.resolutiondate);
        const empty =
          spec.id === 'resolved' ? `${ISSUE_SQL.resolutiondate} IS NULL` : '0';
        return emptiness(empty) ?? compareTime(column, op, value);
      }
      case 'day': {
        const column =
          spec.id === 'due'
            ? ISSUE_SQL.duedate
            : site.startDate
              ? customPath(site.startDate)
              : null;
        if (!column) {
          throw new Unanswerable(
            'Relay doesn’t know this site’s start date field yet',
          );
        }
        return emptiness(`${column} IS NULL`) ?? compareDay(column, op, value);
      }
      case 'number': {
        if (site.points.length === 0) {
          throw new Unanswerable(
            'Relay doesn’t know this site’s story points field yet',
          );
        }
        const column = pointsColumn(site.points);
        return (
          emptiness(`${column} IS NULL`) ?? compareNumber(column, op, value)
        );
      }
      case 'sprint': {
        if (!site.sprint) {
          throw new Unanswerable(
            'Relay doesn’t know this site’s sprint field yet',
          );
        }
        const path = `$.fields.${site.sprint}`;
        const none = `coalesce(json_array_length(i.raw, '${path}'), 0) = 0`;
        const sprint = (test: string) =>
          `EXISTS (SELECT 1 FROM json_each(i.raw, '${path}') s WHERE ${test})`;
        const state = `json_extract(s.value, '$.state')`;
        const one = (item: JqlValue) => {
          if (item.kind === 'function') {
            const name = item.name.toLowerCase();
            if (name === 'opensprints')
              return sprint(`${state} IN ('active', 'future')`);
            return sprint(
              `${state} = '${name === 'closedsprints' ? 'closed' : 'future'}'`,
            );
          }
          const named = param(textOf(item));
          return sprint(
            `(json_extract(s.value, '$.name') = ${named} COLLATE NOCASE
              OR CAST(json_extract(s.value, '$.id') AS TEXT) = ${named})`,
          );
        };
        return emptiness(none) ?? equality(op, value, one, none);
      }
      case 'presence':
        return emptiness(isEmpty ?? '1') ?? '0';
      case 'order':
        throw new Unanswerable('Jira answers it');
      default:
        break;
    }

    // Names: project, status, type, priority, people, lists, epics.
    switch (spec.id) {
      case 'statusCategory': {
        const empty = '0';
        return (
          emptiness(empty) ??
          equality(
            op,
            value,
            (item) => {
              const category = jqlStatusCategory(textOf(item));
              return category ? `i.status_category = ${param(category)}` : '0';
            },
            empty,
          )
        );
      }
      case 'resolution': {
        const unresolved = `${ISSUE_SQL.resolutiondate} IS NULL`;
        const empty = emptiness(unresolved);
        if (empty) return empty;
        const items = values(value);
        if (
          items.every(
            (item) =>
              item.kind === 'empty' ||
              (item.kind === 'text' &&
                item.text.toLowerCase() === 'unresolved'),
          )
        ) {
          return op === '=' || op === 'in' ? unresolved : `NOT (${unresolved})`;
        }
        throw new Unanswerable('Relay doesn’t keep resolutions’ names');
      }
      case 'watcher': {
        const mine = values(value).every(
          (item) => item.kind === 'function' || textOf(item) === 'me',
        );
        if (!mine || op === 'is' || op === 'is not') {
          throw new Unanswerable('Relay only knows whether you watch an issue');
        }
        const watching = `${ISSUE_SQL.watching} = 1`;
        return op === '=' || op === 'in'
          ? watching
          : `NOT coalesce(${watching}, 0)`;
      }
      case 'worklogAuthor': {
        const logged = (item: JqlValue) =>
          helpers.exists(
            'issue_worklogs',
            'issue_key',
            ` AND ${helpers.person('x.author_id', 'x.author_name', textOf(item))}`,
          );
        const empty = `NOT ${helpers.exists('issue_worklogs')}`;
        return emptiness(empty) ?? equality(op, value, logged, empty);
      }
      default:
        break;
    }

    const name = OPERATOR_OF[spec.id];
    if (!name) throw new Unanswerable('Jira answers it');
    const empty = emptyOf(spec);
    if (op === '>' || op === '>=' || op === '<' || op === '<=') {
      // priority > Low: more important than Low, a lower rank.
      const rank = priorityRank();
      const of = site.priorities.findIndex(
        (priority) => priority.toLowerCase() === textOf(value).toLowerCase(),
      );
      if (of < 0) {
        throw new PlanError(
          `“${jqlText(text, value.span)}” isn’t one of this site’s priorities.`,
          value.span,
        );
      }
      const flipped = { '>': '<', '>=': '<=', '<': '>', '<=': '>=' }[op];
      return `(${rank} IS NOT NULL AND ${rank} ${flipped} ${param(of)})`;
    }
    return (
      emptiness(empty) ??
      equality(op, value, (item) => operator(name, textOf(item)) ?? '0', empty)
    );
  };

  /** Whether a name field is empty. */
  const emptyOf = (spec: JqlFieldSpec): string => {
    const has = HAS[spec.id];
    if (has) return `NOT ${operator('has', has) ?? '0'}`;
    switch (spec.id) {
      case 'priority':
        return `${ISSUE_SQL.priority} IS NULL`;
      case 'parent':
        // An epic's issues have it as their parent.
        return 'i.parent_key IS NULL AND i.epic_key IS NULL';
      case 'reporter':
        return `${ISSUE_SQL.reporterId} IS NULL`;
      case 'component':
        return `NOT ${helpers.rawCount(ISSUE_SQL.components)}`;
      case 'fixVersion':
        return `NOT ${helpers.rawCount(ISSUE_SQL.fixVersions)}`;
      default:
        // Project, status and type are always set.
        return '0';
    }
  };

  try {
    const where = query.where ? compile(query.where, false) : '1';
    const orderBy = orderOf(query.orderBy, { priorityRank, site, skip });
    return { ok: true, where, params, orderBy, fts, unsupported };
  } catch (error) {
    if (error instanceof PlanError) {
      return {
        ok: false,
        error: {
          message: error.message,
          start: error.at.start,
          end: error.at.end,
        },
      };
    }
    throw error;
  }
}

/**
 * Jira's text search as an FTS5 expression: its words (all of them, in
 * any order), "quoted" ones as a phrase, `word*` as a prefix; in one
 * column, or every one. Null when it holds no word.
 */
function ftsQuery(text: string, column: string | null): string | null {
  const scope = column ? `${column} : ` : '';
  const phrase = /^\s*"(.*)"\s*$/.exec(text);
  if (phrase) {
    return HAS_TEXT.test(phrase[1]) ? `${scope}${ftsString(phrase[1])}` : null;
  }
  const words = text
    .split(/\s+/)
    .map((word) => {
      const prefix = word.endsWith('*');
      const bare = word.replace(/[*?]/g, '');
      return HAS_TEXT.test(bare)
        ? `${scope}${ftsString(bare)}${prefix ? '*' : ''}`
        : null;
    })
    .filter((word): word is string => word !== null);
  return words.length ? words.join(' ') : null;
}

/** An issue's story points: in whichever of the site's fields it uses. */
function pointsColumn(ids: string[]): string {
  const columns = ids.map((id) => `json_extract(i.raw, '$.fields.${id}')`);
  return columns.length === 1 ? columns[0] : `coalesce(${columns.join(', ')})`;
}

/** Jira's default direction: dates newest first, the rest ascending. */
const DESCENDING_FIRST = new Set(['created', 'updated', 'resolved']);

/** ORDER BY as SQL; the newest first when it has none. */
function orderOf(
  sorts: JqlSort[],
  {
    priorityRank,
    site,
    skip,
  }: {
    priorityRank: () => string;
    site: JqlSite;
    skip: (span: { start: number; end: number }, reason: string) => void;
  },
): string {
  const parts: string[] = [];
  for (const sort of sorts) {
    const spec = jqlField(sort.field);
    const desc =
      sort.direction === 'desc' ||
      (sort.direction === null && !!spec && DESCENDING_FIRST.has(spec.id));
    const dir = desc ? 'DESC' : 'ASC';
    // Empty values last, either way.
    const last = (column: string) => [
      `(${column}) IS NULL`,
      `${column} ${dir}`,
    ];
    const columns = (() => {
      switch (spec?.id) {
        case 'key':
          return [
            `i.project_key ${dir}`,
            `CAST(substr(i.key, length(i.project_key) + 2) AS INTEGER) ${dir}`,
          ];
        case 'id':
          return [`CAST(i.id AS INTEGER) ${dir}`];
        case 'created':
          return [`i.created_at ${dir}`];
        case 'updated':
          return [`i.updated_at ${dir}`];
        case 'resolved':
          return last(ISSUE_SQL.resolutiondate);
        case 'due':
          return last(ISSUE_SQL.duedate);
        case 'summary':
          return [`i.summary COLLATE NOCASE ${dir}`];
        case 'project':
          return [`i.project_key ${dir}`];
        case 'issuetype':
          return [`i.issue_type COLLATE NOCASE ${dir}`];
        case 'status':
          // Workflow order: to do, in progress, done, then by name.
          return [
            `CASE i.status_category WHEN 'new' THEN 0 WHEN 'indeterminate' THEN 1 ELSE 2 END ${dir}`,
            `i.status_name COLLATE NOCASE ${dir}`,
          ];
        case 'assignee':
        case 'reporter':
          return last(`${ISSUE_SQL.personName(spec.id)} COLLATE NOCASE`);
        case 'priority':
          try {
            // Highest first is DESC: the lowest rank.
            return [
              `${priorityRank()} IS NULL`,
              `${priorityRank()} ${desc ? 'ASC' : 'DESC'}`,
            ];
          } catch {
            skip(sort.span, 'Relay doesn’t know this site’s priorities yet');
            return [];
          }
        case 'points':
          if (site.points.length === 0) break;
          return last(pointsColumn(site.points));
        case 'startDate':
          if (!site.startDate) break;
          return last(`json_extract(i.raw, '$.fields.${site.startDate}')`);
        default:
          break;
      }
      skip(
        sort.span,
        spec?.id === 'rank'
          ? 'Relay doesn’t keep the board’s rank'
          : `Relay can’t order by ${sort.field}`,
      );
      return [];
    })();
    parts.push(...columns);
  }
  // Ties, and no order at all: the newest change first, then by key.
  parts.push('i.updated_at DESC', 'i.key');
  return parts.join(', ');
}
