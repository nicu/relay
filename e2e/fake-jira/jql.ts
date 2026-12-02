// The JQL the app sends, and nothing else: a query with any other clause is
// `Unsupported`, which the server answers 501, so a new query never passes
// by accident. AND, OR, NOT and parentheses combine the clauses below.

import type { Issue, State } from './state';

export class Unsupported extends Error {}

type Token =
  | { kind: 'word'; value: string }
  | { kind: 'string'; value: string }
  | { kind: 'op'; value: string }
  | { kind: 'punct'; value: '(' | ')' | ',' };

function tokenize(jql: string): Token[] {
  const tokens: Token[] = [];
  let at = 0;
  while (at < jql.length) {
    const char = jql[at];
    if (/\s/.test(char)) {
      at++;
    } else if (char === '"' || char === "'") {
      let value = '';
      at++;
      while (at < jql.length && jql[at] !== char) {
        if (jql[at] === '\\') at++;
        value += jql[at++];
      }
      at++;
      tokens.push({ kind: 'string', value });
    } else if (char === '(' || char === ')' || char === ',') {
      tokens.push({ kind: 'punct', value: char });
      at++;
    } else if (/[=!<>~]/.test(char)) {
      const two = jql.slice(at, at + 2);
      const value = ['!=', '>=', '<=', '!~'].includes(two) ? two : char;
      tokens.push({ kind: 'op', value });
      at += value.length;
    } else {
      const word = /^[^\s()",=!<>~]+/.exec(jql.slice(at))?.[0] ?? char;
      // A function: `currentUser()`, `updatedBy("x", "y")`.
      tokens.push({ kind: 'word', value: word });
      at += word.length;
    }
  }
  return tokens;
}

/** A value as the query gives it: text, a function call, or a list. */
type Value =
  | { kind: 'text'; value: string }
  | { kind: 'call'; name: string; args: string[] }
  | { kind: 'list'; values: Value[] };

type Predicate = (issue: Issue) => boolean;
interface Order {
  field: string;
  descending: boolean;
}

const DAY = 86_400_000;
const UNITS: Record<string, number> = {
  m: 60_000,
  h: 3_600_000,
  d: DAY,
  w: 7 * DAY,
};

class Parser {
  private at = 0;
  constructor(
    private readonly tokens: Token[],
    private readonly state: State,
    private readonly now: number,
  ) {}

  private peek(offset = 0) {
    return this.tokens[this.at + offset];
  }
  private isWord(word: string, offset = 0) {
    const token = this.peek(offset);
    return token?.kind === 'word' && token.value.toUpperCase() === word;
  }
  private take() {
    const token = this.tokens[this.at++];
    if (!token) throw new Unsupported('The query ends too soon.');
    return token;
  }
  private expect(kind: Token['kind'], value?: string) {
    const token = this.take();
    if (token.kind !== kind || (value && token.value.toUpperCase() !== value))
      throw new Unsupported(`Expected ${value ?? kind}, found ${token.value}.`);
    return token;
  }

  parse(): { where: Predicate; order: Order[] } {
    const where = this.peek() && !this.isWord('ORDER') ? this.or() : () => true;
    const order: Order[] = [];
    if (this.isWord('ORDER')) {
      this.take();
      this.expect('word', 'BY');
      do {
        if (order.length) this.take();
        const field = this.expect('word').value.toLowerCase();
        let descending = false;
        if (this.isWord('ASC') || this.isWord('DESC'))
          descending = this.take().value.toUpperCase() === 'DESC';
        order.push({ field, descending });
      } while (this.peek()?.value === ',');
    }
    if (this.peek()) throw new Unsupported(`Unexpected ${this.peek()?.value}.`);
    return { where, order };
  }

  private or(): Predicate {
    const parts = [this.and()];
    while (this.isWord('OR')) {
      this.take();
      parts.push(this.and());
    }
    return (issue) => parts.some((part) => part(issue));
  }

  private and(): Predicate {
    const parts = [this.not()];
    while (this.isWord('AND')) {
      this.take();
      parts.push(this.not());
    }
    return (issue) => parts.every((part) => part(issue));
  }

  private not(): Predicate {
    if (this.isWord('NOT')) {
      this.take();
      const inner = this.not();
      return (issue) => !inner(issue);
    }
    if (this.peek()?.value === '(') {
      this.take();
      const inner = this.or();
      this.expect('punct', ')');
      return inner;
    }
    return this.clause();
  }

  private value(): Value {
    const token = this.take();
    if (token.kind === 'punct' && token.value === '(') {
      const values: Value[] = [];
      while (this.peek()?.value !== ')') {
        if (values.length) this.expect('punct', ',');
        values.push(this.value());
      }
      this.take();
      return { kind: 'list', values };
    }
    if (token.kind === 'string') return { kind: 'text', value: token.value };
    if (token.kind !== 'word')
      throw new Unsupported(`Bad value ${token.value}.`);
    if (this.peek()?.value === '(') {
      this.take();
      const args: string[] = [];
      while (this.peek()?.value !== ')') {
        if (args.length) this.expect('punct', ',');
        args.push(this.take().value);
      }
      this.take();
      return { kind: 'call', name: token.value.toLowerCase(), args };
    }
    return { kind: 'text', value: token.value };
  }

  private clause(): Predicate {
    const field = this.expect('word').value;
    const name = field.toLowerCase();
    if (this.isWord('IS')) {
      this.take();
      const negated = this.isWord('NOT') && !!this.take();
      if (!this.isWord('EMPTY') && !this.isWord('NULL'))
        throw new Unsupported(`${field} IS what?`);
      this.take();
      const read = this.reader(name);
      return (issue) => (read(issue).length === 0) !== negated;
    }
    if (this.isWord('CHANGED')) return this.changed(name);
    if (this.isWord('WAS')) return this.was(name);
    let op: string;
    if (this.isWord('NOT') && this.isWord('IN', 1)) {
      this.at += 2;
      op = 'not in';
    } else if (this.isWord('IN')) {
      this.take();
      op = 'in';
    } else {
      op = this.expect('op').value;
    }
    const value = this.value();
    if (name === 'issue' && op === 'in') return this.issueIn(value);
    return this.compare(name, op, value);
  }

  /** What the clause's field holds on an issue, as text. */
  private reader(name: string): (issue: Issue) => string[] {
    const fields = (issue: Issue) => issue.fields as Record<string, unknown>;
    const account = (key: string) => (issue: Issue) => {
      const id = (fields(issue)[key] as { accountId?: string } | null)
        ?.accountId;
      return id ? [id] : [];
    };
    switch (name) {
      case 'assignee':
      case 'reporter':
        return account(name);
      case 'watcher':
        return (issue) => (issue.watching ? [this.state.me.accountId] : []);
      case 'key':
      case 'issuekey':
        return (issue) => [issue.key];
      case 'parent':
        return (issue) => {
          const key = (fields(issue).parent as { key?: string } | null)?.key;
          return key ? [key] : [];
        };
      case 'project':
        return (issue) => [
          (fields(issue).project as { key?: string }).key ?? '',
        ];
      case 'type':
      case 'issuetype':
        return (issue) => [
          (fields(issue).issuetype as { name?: string }).name ?? '',
        ];
      case 'status':
        return (issue) => [
          (fields(issue).status as { name?: string }).name ?? '',
        ];
      case 'statuscategory':
        return (issue) => {
          const key = (
            fields(issue).status as { statusCategory?: { key?: string } }
          ).statusCategory?.key;
          return [
            { new: 'To Do', indeterminate: 'In Progress', done: 'Done' }[
              key ?? ''
            ] ?? '',
          ];
        };
      case 'sprint':
        // The demo has no sprints.
        return () => [];
      default:
        throw new Unsupported(`The fake doesn't know the field ${name}.`);
    }
  }

  private texts(value: Value): string[] {
    if (value.kind === 'list')
      return value.values.flatMap((v) => this.texts(v));
    if (value.kind === 'call') {
      if (value.name === 'currentuser') return [this.state.me.accountId];
      // No sprints in the demo: these name none.
      if (value.name === 'opensprints' || value.name === 'futuresprints')
        return [];
      throw new Unsupported(`The fake doesn't know ${value.name}().`);
    }
    return [value.value];
  }

  /**
   * A date in a clause: `-7d`, `"2026/11/01 10:00"`, `"2026-11-01"`, or
   * milliseconds since 1970 (`1795341000000`), as Jira reads a bare number.
   */
  private time(value: Value): number {
    if (value.kind !== 'text') throw new Unsupported('A date, please.');
    const relative = /^([-+]?\d+)([mhdw])$/.exec(value.value);
    if (relative) return this.now + Number(relative[1]) * UNITS[relative[2]];
    if (/^\d{12,}$/.test(value.value)) return Number(value.value);
    const date = /^(\d{4})[/-](\d{2})[/-](\d{2})(?:\s+(\d{2}):(\d{2}))?$/.exec(
      value.value,
    );
    if (!date) throw new Unsupported(`The fake reads no date ${value.value}.`);
    const [, y, mo, d, h = '0', mi = '0'] = date;
    return new Date(+y, +mo - 1, +d, +h, +mi).getTime();
  }

  private compare(name: string, op: string, value: Value): Predicate {
    if (name === 'updated' || name === 'created') {
      const at = this.time(value);
      const of = (issue: Issue) => Date.parse(String(issue.fields[name]));
      return comparing(op, (issue) => of(issue) - at);
    }
    if (name === 'worklogdate') {
      const at = this.time(value);
      const day = (started: string) => {
        const date = new Date(started);
        return new Date(
          date.getFullYear(),
          date.getMonth(),
          date.getDate(),
        ).getTime();
      };
      const test = comparing(op, (diff: number) => diff);
      return (issue) =>
        issue.worklogs.some((worklog) => test(day(worklog.started) - at));
    }
    if (name === 'worklogauthor') {
      const ids = this.texts(value);
      return (issue) =>
        issue.worklogs.some((worklog) =>
          ids.includes(worklog.author.accountId),
        );
    }
    if (op === '~') return this.contains(name, value);
    const read = this.reader(name);
    const wanted = this.texts(value).map((text) => text.toLowerCase());
    const has = (issue: Issue) =>
      read(issue).some((text) => wanted.includes(text.toLowerCase()));
    if (op === '=' || op === 'in') return has;
    if (op === '!=' || op === 'not in') return (issue) => !has(issue);
    throw new Unsupported(`The fake doesn't compare ${name} with ${op}.`);
  }

  /**
   * `comment ~ currentUser()` and the like: an @mention of the user. And
   * `text ~ "pay step*"` as ⌘P sends it: every word in the summary, the
   * description or a comment, the last one as a word's start (`*`).
   */
  private contains(name: string, value: Value): Predicate {
    if (name === 'text' && value.kind === 'text')
      return textMatches(value.value);
    if (value.kind !== 'call' || value.name !== 'currentuser')
      throw new Unsupported(`The fake searches no text (${name} ~).`);
    const me = this.state.me.accountId;
    if (name === 'comment')
      return (issue) =>
        issue.comments.some((comment) => mentions(comment.body).includes(me));
    if (name === 'description')
      return (issue) => mentions(issue.fields.description).includes(me);
    // Rich-text custom fields: the demo has none.
    if (/^cf\[\d+\]$/.test(name)) return () => false;
    throw new Unsupported(`The fake searches no ${name}.`);
  }

  /** `assignee WAS currentUser()`: holds it now, or did before. */
  private was(name: string): Predicate {
    this.take();
    if (name !== 'assignee') throw new Unsupported(`${name} WAS`);
    const ids = this.texts(this.value());
    const now = this.reader(name);
    return (issue) =>
      now(issue).some((id) => ids.includes(id)) ||
      issue.histories.some((history) =>
        history.items.some(
          (item) =>
            item.fieldId === name &&
            [item.from, item.to].some((id) => ids.includes(id ?? '')),
        ),
      );
  }

  /**
   * `assignee CHANGED FROM currentUser() AFTER -30d`, and `status CHANGED
   * BY currentUser()`.
   */
  private changed(name: string): Predicate {
    this.take();
    if (this.isWord('BY')) {
      this.take();
      const by = this.texts(this.value());
      return (issue) =>
        issue.histories.some(
          (history) =>
            by.includes(history.author.accountId) &&
            history.items.some((item) => item.fieldId === name),
        );
    }
    this.expect('word', 'FROM');
    const from = this.texts(this.value());
    this.expect('word', 'AFTER');
    const after = this.time(this.value());
    if (name !== 'assignee') throw new Unsupported(`${name} CHANGED`);
    return (issue) =>
      issue.histories.some(
        (history) =>
          Date.parse(history.created) > after &&
          history.items.some(
            (item) =>
              item.fieldId === 'assignee' && from.includes(item.from ?? ''),
          ),
      );
  }

  /** `issue in updatedBy("id", "date")`: changed or commented on by them since. */
  private issueIn(value: Value): Predicate {
    if (value.kind !== 'call' || value.name !== 'updatedby')
      throw new Unsupported('issue in what?');
    const [id, date] = value.args;
    const since = this.time({ kind: 'text', value: date });
    return (issue) =>
      issue.histories.some(
        (history) =>
          history.author.accountId === id &&
          Date.parse(history.created) >= since,
      ) ||
      issue.comments.some(
        (comment) =>
          comment.author.accountId === id &&
          Date.parse(comment.updated) >= since,
      );
  }
}

function comparing<T>(op: string, diff: (subject: T) => number) {
  return (subject: T) => {
    const d = diff(subject);
    switch (op) {
      case '=':
        return d === 0;
      case '>=':
        return d >= 0;
      case '<=':
        return d <= 0;
      case '>':
        return d > 0;
      case '<':
        return d < 0;
      default:
        throw new Unsupported(`The fake doesn't compare dates with ${op}.`);
    }
  };
}

/** The account ids an ADF document @mentions. */
/** The words of an ADF document, in order. */
function adfText(doc: unknown): string {
  if (!doc || typeof doc !== 'object') return '';
  const { text, content } = doc as { text?: string; content?: unknown[] };
  return [text ?? '', ...(content ?? []).map(adfText)].join(' ');
}

/** `text ~`'s words: each a whole word, a trailing `*` a word's start. */
function textMatches(query: string): (issue: Issue) => boolean {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const tests = words.map((word) => {
    const prefix = word.endsWith('*');
    const bare = word.replace(/\*$/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`\\b${bare}${prefix ? '' : '\\b'}`);
  });
  return (issue) => {
    const all = [
      String(issue.fields.summary ?? ''),
      adfText(issue.fields.description),
      ...issue.comments.map((comment) => adfText(comment.body)),
    ]
      .join(' ')
      .toLowerCase();
    return tests.every((test) => test.test(all));
  };
}

export function mentions(doc: unknown): string[] {
  const found: string[] = [];
  const walk = (node: unknown) => {
    if (!node || typeof node !== 'object') return;
    const { type, attrs, content } = node as {
      type?: string;
      attrs?: { id?: string };
      content?: unknown[];
    };
    if (type === 'mention' && attrs?.id) found.push(attrs.id);
    for (const child of content ?? []) walk(child);
  };
  walk(doc);
  return found;
}

/** The issues a query finds, in its order. Throws `Unsupported`. */
export function runJql(state: State, jql: string, now = Date.now()): Issue[] {
  const { where, order } = new Parser(tokenize(jql), state, now).parse();
  const found = [...state.issues.values()].filter(where);
  const sortable = (issue: Issue, field: string) => {
    if (field === 'updated' || field === 'created')
      return Date.parse(String(issue.fields[field]));
    if (field === 'key') return Number(issue.key.split('-')[1]);
    throw new Unsupported(`The fake orders by no ${field}.`);
  };
  return found.sort((a, b) => {
    for (const { field, descending } of order) {
      const diff = sortable(a, field) - sortable(b, field);
      if (diff) return descending ? -diff : diff;
    }
    return 0;
  });
}
