// JQL's grammar, read into a tree (ast.ts). Pure: main's planner, the
// filter bar and MCP read queries the same way. What Jira accepts that
// isn't here is an error pointing at where reading stopped; a field Relay
// doesn't know is not an error (Jira may have it): the planner asks Jira.
//
//   query     := or? (ORDER BY sort ("," sort)*)?
//   or        := and (OR and)*
//   and       := not (AND not)*
//   not       := (NOT | "!") not | "(" or ")" | clause
//   clause    := field operator value predicate*
//   operator  := = != ~ !~ > >= < <= | [NOT] IN | IS [NOT] | WAS [NOT] [IN] | CHANGED
//   value     := word | "string" | function | "(" value ("," value)* ")" | EMPTY | NULL
//   function  := word "(" (value ("," value)*)? ")"
//   predicate := (AFTER | BEFORE | ON | BY | FROM | TO) value | DURING "(" value "," value ")"

import type {
  JqlClause,
  JqlError,
  JqlNode,
  JqlOperator,
  JqlParse,
  JqlPredicate,
  JqlSort,
  JqlSpan,
  JqlValue,
} from './ast';
import { jqlField, jqlTakes } from './fields';

type Token =
  | { kind: 'word'; text: string; span: JqlSpan }
  | { kind: 'string'; text: string; span: JqlSpan }
  | { kind: 'op'; text: string; span: JqlSpan }
  | { kind: 'punct'; text: '(' | ')' | ','; span: JqlSpan }
  | { kind: 'end'; text: ''; span: JqlSpan };

class JqlSyntaxError extends Error {
  constructor(
    message: string,
    readonly span: JqlSpan,
  ) {
    super(message);
  }
}

const RESERVED = new Set([
  'and',
  'or',
  'not',
  'in',
  'is',
  'was',
  'changed',
  'order',
  'empty',
  'null',
]);
const PREDICATES = new Set(['after', 'before', 'on', 'by', 'from', 'to']);

/** A word runs to a space, a quote, a bracket, a comma or an operator. */
const WORD = /^[^\s()",=!<>~&|']+/;

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (at < text.length) {
    const char = text[at];
    if (/\s/.test(char)) {
      at++;
      continue;
    }
    const start = at;
    if (char === '"' || char === "'") {
      let value = '';
      at++;
      while (at < text.length && text[at] !== char) {
        if (text[at] === '\\' && at + 1 < text.length) at++;
        value += text[at++];
      }
      if (at >= text.length) {
        throw new JqlSyntaxError('This quote isn’t closed.', {
          start,
          end: text.length,
        });
      }
      at++;
      tokens.push({ kind: 'string', text: value, span: { start, end: at } });
    } else if (char === '(' || char === ')' || char === ',') {
      at++;
      tokens.push({ kind: 'punct', text: char, span: { start, end: at } });
    } else if (char === '&' || char === '|') {
      const two = text.slice(at, at + 2);
      if (two !== '&&' && two !== '||') {
        throw new JqlSyntaxError(`Did you mean ${char}${char}?`, {
          start,
          end: at + 1,
        });
      }
      at += 2;
      tokens.push({
        kind: 'word',
        text: two === '&&' ? 'and' : 'or',
        span: { start, end: at },
      });
    } else if ('=!<>~'.includes(char)) {
      const two = text.slice(at, at + 2);
      const op = ['!=', '>=', '<=', '!~'].includes(two) ? two : char;
      at += op.length;
      // `!` alone is NOT.
      if (op === '!') {
        tokens.push({ kind: 'word', text: 'not', span: { start, end: at } });
      } else {
        tokens.push({ kind: 'op', text: op, span: { start, end: at } });
      }
    } else {
      const word = WORD.exec(text.slice(at))?.[0] ?? char;
      at += word.length;
      tokens.push({ kind: 'word', text: word, span: { start, end: at } });
    }
  }
  tokens.push({
    kind: 'end',
    text: '',
    span: { start: text.length, end: text.length },
  });
  return tokens;
}

const spanOf = (from: JqlSpan, to: JqlSpan): JqlSpan => ({
  start: from.start,
  end: to.end,
});

/** How a token reads in a message: `"="`, `"status"`, the end. */
const shown = (token: Token) =>
  token.kind === 'end'
    ? 'the end'
    : token.kind === 'string'
      ? `"${token.text}"`
      : `“${token.text}”`;

class Parser {
  private at = 0;
  constructor(private readonly tokens: Token[]) {}

  private get token(): Token {
    return this.tokens[this.at];
  }
  private next(): Token {
    return this.tokens[this.at++];
  }
  /** The current token is this keyword (unquoted, any case). */
  private isWord(...words: string[]): boolean {
    const token = this.token;
    return token.kind === 'word' && words.includes(token.text.toLowerCase());
  }
  private isPunct(text: '(' | ')' | ','): boolean {
    return this.token.kind === 'punct' && this.token.text === text;
  }
  private fail(message: string, token = this.token): never {
    throw new JqlSyntaxError(message, token.span);
  }
  private expectPunct(text: '(' | ')' | ',', message: string): Token {
    if (!this.isPunct(text)) this.fail(message);
    return this.next();
  }

  query() {
    const where =
      this.token.kind === 'end' || this.isWord('order') ? null : this.or();
    const whereEnd = this.token.span.start;
    const orderBy: JqlSort[] = [];
    if (this.isWord('order')) {
      this.next();
      if (!this.isWord('by')) this.fail('Expected BY after ORDER.');
      this.next();
      do {
        if (orderBy.length > 0) this.next(); // the comma
        orderBy.push(this.sort());
      } while (this.isPunct(','));
    }
    if (this.token.kind !== 'end') {
      if (this.isPunct(')')) this.fail('This bracket closes nothing.');
      this.fail(`Expected AND, OR or ORDER BY before ${shown(this.token)}.`);
    }
    return { where, orderBy, whereEnd };
  }

  private sort(): JqlSort {
    const field = this.token;
    if (field.kind !== 'word' && field.kind !== 'string') {
      this.fail('Expected a field to order by.');
    }
    this.next();
    let direction: JqlSort['direction'] = null;
    let end = field.span;
    if (this.isWord('asc', 'desc')) {
      const token = this.next();
      direction = token.text.toLowerCase() as 'asc' | 'desc';
      end = token.span;
    }
    return { field: field.text, direction, span: spanOf(field.span, end) };
  }

  private or(): JqlNode {
    const items = [this.and()];
    while (this.isWord('or')) {
      this.next();
      items.push(this.and());
    }
    return items.length === 1
      ? items[0]
      : {
          kind: 'or',
          items,
          span: spanOf(items[0].span, items[items.length - 1].span),
        };
  }

  private and(): JqlNode {
    const items = [this.not()];
    while (this.isWord('and')) {
      this.next();
      items.push(this.not());
    }
    return items.length === 1
      ? items[0]
      : {
          kind: 'and',
          items,
          span: spanOf(items[0].span, items[items.length - 1].span),
        };
  }

  private not(): JqlNode {
    if (this.isWord('not')) {
      const token = this.next();
      const item = this.not();
      return { kind: 'not', item, span: spanOf(token.span, item.span) };
    }
    if (this.isPunct('(')) {
      const open = this.next();
      if (this.isPunct(')'))
        this.fail('Expected a clause inside the brackets.');
      const inner = this.or();
      if (!this.isPunct(')')) {
        if (this.token.kind === 'end') {
          throw new JqlSyntaxError('This bracket isn’t closed.', open.span);
        }
        this.fail(`Expected AND, OR or ")" before ${shown(this.token)}.`);
      }
      const close = this.next();
      return { ...inner, span: spanOf(open.span, close.span) } as JqlNode;
    }
    return this.clause();
  }

  private clause(): JqlClause {
    const field = this.token;
    if (field.kind === 'end')
      this.fail('Expected a clause, like status = Done.');
    if (field.kind === 'op' || field.kind === 'punct') {
      this.fail(`Expected a field before ${shown(field)}.`);
    }
    if (field.kind === 'word' && RESERVED.has(field.text.toLowerCase())) {
      this.fail(`Expected a field, not ${field.text.toUpperCase()}.`);
    }
    this.next();
    const operator = this.operator(field);
    const value = operator === 'changed' ? null : this.value(operator);
    const predicates =
      operator.startsWith('was') || operator === 'changed'
        ? this.predicates()
        : [];
    const last =
      predicates.at(-1)?.values.at(-1)?.span ?? value?.span ?? field.span;
    const clause: JqlClause = {
      kind: 'clause',
      field: field.text,
      fieldSpan: field.span,
      operator,
      value,
      predicates,
      span: spanOf(field.span, last),
    };
    return normalize(clause);
  }

  private operator(field: Token): JqlOperator {
    const token = this.token;
    if (token.kind === 'op') {
      this.next();
      return token.text as JqlOperator;
    }
    if (this.isWord('in')) {
      this.next();
      return 'in';
    }
    if (this.isWord('not')) {
      this.next();
      if (!this.isWord('in')) this.fail('Expected IN after NOT.');
      this.next();
      return 'not in';
    }
    if (this.isWord('is')) {
      this.next();
      if (this.isWord('not')) {
        this.next();
        return 'is not';
      }
      return 'is';
    }
    if (this.isWord('was')) {
      this.next();
      const not = this.isWord('not');
      if (not) this.next();
      const isIn = this.isWord('in');
      if (isIn) this.next();
      return `was${not ? ' not' : ''}${isIn ? ' in' : ''}` as JqlOperator;
    }
    if (this.isWord('changed')) {
      this.next();
      return 'changed';
    }
    this.fail(
      token.kind === 'end'
        ? `Expected an operator after “${field.text}”, like = or IN.`
        : `Expected an operator after “${field.text}”, like = or IN, not ${shown(token)}.`,
    );
  }

  private value(operator: JqlOperator): JqlValue {
    const token = this.token;
    const after = operator.toUpperCase();
    if (token.kind === 'end') this.fail(`Expected a value after ${after}.`);
    if (operator === 'is' || operator === 'is not') {
      if (!this.isWord('empty', 'null')) {
        this.fail(`Expected EMPTY or NULL after ${after}.`);
      }
      return { kind: 'empty', span: this.next().span };
    }
    if (operator.endsWith('in')) {
      if (this.isPunct('(')) return this.list();
      const value = this.single(after);
      if (value.kind !== 'function') {
        this.fail(`Expected “(” after ${after}: a list, like (a, b).`, token);
      }
      return value;
    }
    return this.single(after);
  }

  private list(): JqlValue {
    const open = this.next();
    const items: JqlValue[] = [];
    if (this.isPunct(')')) this.fail('Expected a value in the list.');
    for (;;) {
      items.push(this.single('“(”'));
      if (this.isPunct(',')) {
        this.next();
        continue;
      }
      if (this.isPunct(')')) break;
      if (this.token.kind === 'end') {
        throw new JqlSyntaxError('This list isn’t closed.', open.span);
      }
      this.fail(`Expected “,” or “)” in the list, not ${shown(this.token)}.`);
    }
    const close = this.next();
    return { kind: 'list', items, span: spanOf(open.span, close.span) };
  }

  /** One value: a word, a string, a function call, EMPTY. */
  private single(after: string): JqlValue {
    const token = this.token;
    if (token.kind === 'string') {
      this.next();
      return { kind: 'text', text: token.text, quoted: true, span: token.span };
    }
    if (token.kind !== 'word') {
      this.fail(
        token.kind === 'end'
          ? `Expected a value after ${after}.`
          : `Expected a value after ${after}, not ${shown(token)}.`,
      );
    }
    const lower = token.text.toLowerCase();
    if (lower === 'empty' || lower === 'null') {
      this.next();
      return { kind: 'empty', span: token.span };
    }
    if (RESERVED.has(lower)) {
      this.fail(
        `Expected a value after ${after}, not ${token.text.toUpperCase()}.`,
      );
    }
    this.next();
    if (!this.isPunct('(')) {
      return {
        kind: 'text',
        text: token.text,
        quoted: false,
        span: token.span,
      };
    }
    // A function: its arguments are plain values.
    this.next();
    const args: string[] = [];
    while (!this.isPunct(')')) {
      const arg = this.token;
      if (arg.kind !== 'word' && arg.kind !== 'string') {
        if (arg.kind === 'end') {
          this.fail(`Expected “)” to close ${token.text}(.`);
        }
        this.fail(
          `Expected an argument of ${token.text}(), not ${shown(arg)}.`,
        );
      }
      args.push(arg.text);
      this.next();
      if (this.isPunct(',')) this.next();
      else if (!this.isPunct(')')) {
        this.fail(
          `Expected “,” or “)” after ${token.text}(${args.join(', ')}.`,
        );
      }
    }
    const close = this.next();
    return {
      kind: 'function',
      name: token.text,
      args,
      span: spanOf(token.span, close.span),
    };
  }

  private predicates(): JqlPredicate[] {
    const predicates: JqlPredicate[] = [];
    for (;;) {
      if (this.isWord('during')) {
        this.next();
        this.expectPunct('(', 'Expected “(” after DURING.');
        const from = this.single('DURING (');
        this.expectPunct(',', 'Expected “,” between DURING’s dates.');
        const to = this.single('“,”');
        this.expectPunct(')', 'Expected “)” after DURING’s dates.');
        predicates.push({ name: 'during', values: [from, to] });
      } else if (
        this.token.kind === 'word' &&
        PREDICATES.has(this.token.text.toLowerCase())
      ) {
        const name = this.next().text.toLowerCase();
        predicates.push({ name, values: [this.single(name.toUpperCase())] });
      } else {
        return predicates;
      }
    }
  }
}

/** `= EMPTY` is IS EMPTY, as Jira reads it. */
function normalize(clause: JqlClause): JqlClause {
  if (clause.value?.kind !== 'empty') return clause;
  if (clause.operator === '=') return { ...clause, operator: 'is' };
  if (clause.operator === '!=') return { ...clause, operator: 'is not' };
  return clause;
}

/** Operators a known field doesn't take, as Jira refuses them. */
function checkOperators(node: JqlNode | null) {
  if (!node) return;
  if (node.kind !== 'clause') {
    if (node.kind === 'not') checkOperators(node.item);
    else node.items.forEach(checkOperators);
    return;
  }
  const spec = jqlField(node.field);
  if (!spec) return;
  if (spec.sortOnly) {
    throw new JqlSyntaxError(
      `“${node.field}” only orders: use it after ORDER BY.`,
      node.fieldSpan,
    );
  }
  if (!jqlTakes(spec, node.operator)) {
    throw new JqlSyntaxError(
      `“${node.field}” doesn’t take ${node.operator.toUpperCase()}.`,
      {
        start: node.fieldSpan.end,
        end: node.value?.span.start ?? node.span.end,
      },
    );
  }
}

/**
 * Reads JQL into its tree, or says what's wrong and where: the first
 * thing that can't be read, or an operator a known field doesn't take.
 * Empty text is a query that holds everything.
 */
export function parseJql(text: string): JqlParse {
  try {
    const query = new Parser(tokenize(text)).query();
    checkOperators(query.where);
    return { ok: true, query };
  } catch (error) {
    if (!(error instanceof JqlSyntaxError)) throw error;
    const jqlError: JqlError = {
      message: error.message,
      start: error.span.start,
      // An empty span (the end) still marks a character.
      end: Math.max(error.span.end, error.span.start),
    };
    return { ok: false, error: jqlError };
  }
}

/** The clause's text as written, for saying which one wasn't answered. */
export const jqlText = (text: string, span: JqlSpan) =>
  text.slice(span.start, span.end);
