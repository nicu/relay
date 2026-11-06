// JQL as a tree (docs/data-layer.md › JQL): what `parseJql` reads a query
// into, and what the planner in main (db/jql-plan.ts) compiles to SQL.
// Every node keeps where it was in the text, so an error, or a clause the
// local copy can't answer, points at it.

/** Where something is in the query: `[start, end)`, in characters. */
export interface JqlSpan {
  start: number;
  end: number;
}

/** A value on a clause's right side. */
export type JqlValue =
  /** A word or a "quoted string" (`Done`, `"In Review"`, `NW-12`, `-7d`). */
  | { kind: 'text'; text: string; quoted: boolean; span: JqlSpan }
  /** A function call: `currentUser()`, `startOfDay(-1)`, `openSprints()`. */
  | { kind: 'function'; name: string; args: string[]; span: JqlSpan }
  /** `(a, b, c)`, after IN or NOT IN. */
  | { kind: 'list'; items: JqlValue[]; span: JqlSpan }
  /** EMPTY or NULL, after IS or IS NOT (or `=`). */
  | { kind: 'empty'; span: JqlSpan };

/** Comparison operators, lower case. */
export type JqlOperator =
  | '='
  | '!='
  | '~'
  | '!~'
  | '>'
  | '>='
  | '<'
  | '<='
  | 'in'
  | 'not in'
  | 'is'
  | 'is not'
  /** History: answered by Jira only (the local copy keeps no history). */
  | 'was'
  | 'was not'
  | 'was in'
  | 'was not in'
  | 'changed';

/** History operators: what an issue was, not what it is. */
export const HISTORY_OPERATORS: ReadonlySet<JqlOperator> = new Set([
  'was',
  'was not',
  'was in',
  'was not in',
  'changed',
]);

/** A history clause's `AFTER x`, `BY y`, `DURING (a, b)`... */
export interface JqlPredicate {
  name: string;
  values: JqlValue[];
}

/** `field operator value`: one condition. */
export interface JqlClause {
  kind: 'clause';
  /** As written, unquoted (`"Epic Link"` is `Epic Link`). */
  field: string;
  fieldSpan: JqlSpan;
  operator: JqlOperator;
  /** Null only for `changed`, which takes none. */
  value: JqlValue | null;
  predicates: JqlPredicate[];
  span: JqlSpan;
}

export type JqlNode =
  | JqlClause
  | { kind: 'and' | 'or'; items: JqlNode[]; span: JqlSpan }
  | { kind: 'not'; item: JqlNode; span: JqlSpan };

export interface JqlSort {
  field: string;
  /** Null when not written: the field's own default. */
  direction: 'asc' | 'desc' | null;
  span: JqlSpan;
}

export interface JqlQuery {
  /** Null for a query that only orders (`ORDER BY created`), or is empty. */
  where: JqlNode | null;
  orderBy: JqlSort[];
  /** Where ORDER BY starts, if it's there: the query's end otherwise. */
  whereEnd: number;
}

/** What's wrong with a query, and where. */
export interface JqlError {
  message: string;
  start: number;
  end: number;
}

export type JqlParse =
  | { ok: true; query: JqlQuery }
  | { ok: false; error: JqlError };
