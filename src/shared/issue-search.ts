// Search operators for local issue search: what someone types in ⌘K, ⌘P
// or MCP's `search_issues`, read as plain words, "quoted phrases",
// `name:value` operators and `-` negations, all of which must hold.
//
// This file is the reference: SEARCH_OPERATORS below says what each
// operator finds, how its value reads and gives examples, and the palette's
// suggestions, the website's reference and the MCP tool's description are all
// drawn from it. How they become SQL: `planSearch` (main/db/search-plan.ts);
// the design and timings: docs/data-layer.md › Search.
//
// Rules every operator follows:
// - Values take quotes for spaces: `status:"In progress"`. Matching ignores
//   case; names and keys match from their start (`status:in`, `epic:PAY-7`),
//   people by any word of their name (`from:pop`), and `me` is the
//   signed-in user.
// - `-` before any term excludes what it matches: `-is:done`, `-"lorem"`.
// - A `name:` that isn't an operator is plain text (a URL), and a value
//   still being typed (`comment:`, `updated:>7`) is ignored, not an empty
//   result.
// - Only what is stored is searched: descriptions, comments and fields of
//   issues opened in the app or fetched with Fetch Everything.

import {
  addDays,
  addMonths,
  atClock,
  clockSeconds,
  dayOf,
  dayStart,
  HOUR_MS,
} from './calendar';

/** An operator's canonical name. */
export type SearchOperatorName =
  | 'summary'
  | 'description'
  | 'comment'
  | 'field'
  | 'from'
  | 'by'
  | 'mentions'
  | 'assignee'
  | 'reporter'
  | 'status'
  | 'is'
  | 'has'
  | 'project'
  | 'type'
  | 'priority'
  | 'label'
  | 'component'
  | 'version'
  | 'epic'
  | 'parent'
  | 'mentioned'
  | 'updated'
  | 'created'
  | 'due'
  | 'resolved';

/** The groups the operator reference lists operators in, in order. */
export const SEARCH_GROUPS = {
  words: {
    title: 'Words',
    note: 'Plain words match the key, summary, description and comments, stemmed (“locations” finds “location”); the last one also as a prefix while you type. "Quoted words" match in that order.',
  },
  people: {
    title: 'People',
    note: 'A name, any word of it (“pop” finds Ana Pop), or me.',
  },
  fields: {
    title: 'Fields',
    note: 'Names and keys match from their start: status:in finds In progress.',
  },
  state: { title: 'State', note: undefined },
  dates: {
    title: 'Dates',
    note: '>7d since 7 days ago, <7d before then, 2026-10-21 or today that day, 2026-10 that month, +7d ahead. Units: h, d, w, m (months), y. Also >= and <=.',
  },
} as const;

export type SearchOperatorGroup = keyof typeof SEARCH_GROUPS;

export interface SearchOperatorSpec {
  name: SearchOperatorName;
  /** Other names it answers to (`desc:`). */
  aliases?: string[];
  group: SearchOperatorGroup;
  /** What it finds, short: the palette's hint. */
  hint: string;
  /** How it's written (`from:person`). */
  syntax: string;
  /** What it finds, in full: the website's reference. */
  detail: string;
  /** Queries to try, shown in the reference. */
  examples: string[];
  /** Values it takes, when it's a fixed set (`is:`, `has:`). */
  values?: readonly string[];
}

export const IS_VALUES = [
  'open',
  'done',
  'todo',
  'inprogress',
  'mine',
  'unassigned',
  'watching',
] as const;

export const HAS_VALUES = [
  'attachment',
  'comment',
  'description',
  'assignee',
  'epic',
  'parent',
  'label',
  'due',
  'link',
  'subtask',
  'worklog',
] as const;

/** Every operator, in the order the palette suggests them. */
export const SEARCH_OPERATORS: readonly SearchOperatorSpec[] = [
  {
    name: 'comment',
    aliases: ['comments'],
    group: 'words',
    hint: 'Words in a comment',
    syntax: 'comment:words',
    detail:
      'The words in a comment (stemmed). With from: or by:, one comment by that person holds them.',
    examples: ['comment:"refresh token"', 'from:me comment:deploy'],
  },
  {
    name: 'description',
    aliases: ['desc'],
    group: 'words',
    hint: 'Words in the description',
    syntax: 'description:words',
    detail: 'The words in the description.',
    examples: ['description:idempotency'],
  },
  {
    name: 'summary',
    aliases: ['title'],
    group: 'words',
    hint: 'Words in the summary',
    syntax: 'summary:words',
    detail: 'The words in the summary only.',
    examples: ['summary:invoice -is:done'],
  },
  {
    name: 'field',
    group: 'words',
    hint: 'A rich-text field (Testing instructions); the other words go there',
    syntax: 'field:name words',
    detail:
      'A rich-text field, by any part of its name, holding the query’s plain words; any text when there are none.',
    examples: ['field:"Testing instructions" devtools', 'field:release'],
  },
  {
    name: 'from',
    group: 'people',
    hint: 'Commented, logged or acted on by someone (me)',
    syntax: 'from:person',
    detail:
      'Someone commented, logged work or changed something on it. The excerpt shows their newest comment, else what they did last (logged work, a change).',
    examples: ['from:me', 'from:"Ana Pop" comment:review'],
  },
  {
    name: 'by',
    group: 'people',
    hint: 'Comments by someone (me)',
    syntax: 'by:person',
    detail:
      'Someone commented on it; unlike from:, assigning, logging work or other changes don’t count. The excerpt shows their newest comment.',
    examples: ['by:me', 'by:"Ana Pop" comment:review'],
  },
  {
    name: 'mentions',
    group: 'people',
    hint: 'Mentions someone in a comment or the description',
    syntax: 'mentions:person',
    detail: 'A comment or the description @mentions them.',
    examples: ['mentions:me'],
  },
  {
    name: 'assignee',
    group: 'people',
    hint: 'Assigned to someone (me, none)',
    syntax: 'assignee:person',
    detail: 'Assigned to them; none for unassigned.',
    examples: ['assignee:me is:open', 'assignee:none'],
  },
  {
    name: 'reporter',
    group: 'people',
    hint: 'Reported by someone (me)',
    syntax: 'reporter:person',
    detail: 'Reported by them.',
    examples: ['reporter:me'],
  },
  {
    name: 'status',
    group: 'fields',
    hint: 'Status name (“In progress”)',
    syntax: 'status:name',
    detail: 'Its status, by name.',
    examples: ['status:"In progress"'],
  },
  {
    name: 'project',
    group: 'fields',
    hint: 'Project key (PAY)',
    syntax: 'project:KEY',
    detail: 'Its project, by key.',
    examples: ['project:PAY'],
  },
  {
    name: 'type',
    group: 'fields',
    hint: 'Issue type (bug, story)',
    syntax: 'type:name',
    detail: 'Its issue type.',
    examples: ['type:bug is:open'],
  },
  {
    name: 'priority',
    group: 'fields',
    hint: 'Priority name (high)',
    syntax: 'priority:name',
    detail: 'Its priority.',
    examples: ['priority:high'],
  },
  {
    name: 'label',
    aliases: ['labels'],
    group: 'fields',
    hint: 'A label',
    syntax: 'label:name',
    detail: 'One of its labels.',
    examples: ['label:backend'],
  },
  {
    name: 'component',
    group: 'fields',
    hint: 'A component',
    syntax: 'component:name',
    detail: 'One of its components.',
    examples: ['component:api'],
  },
  {
    name: 'version',
    aliases: ['fix'],
    group: 'fields',
    hint: 'A fix version',
    syntax: 'version:name',
    detail: 'One of its fix versions.',
    examples: ['version:2.4'],
  },
  {
    name: 'epic',
    group: 'fields',
    hint: 'In an epic, by key or title',
    syntax: 'epic:KEY',
    detail: 'In an epic, by its key or words of its title.',
    examples: ['epic:PAY-776', 'epic:supplier'],
  },
  {
    name: 'parent',
    group: 'fields',
    hint: 'Under an issue, by key',
    syntax: 'parent:KEY',
    detail: 'A subtask of that issue, or in that epic.',
    examples: ['parent:PAY-12'],
  },
  {
    name: 'mentioned',
    group: 'fields',
    hint: 'Its text names an issue, by key',
    syntax: 'mentioned:KEY',
    detail:
      'Its description, a comment or a rich-text field names that issue’s key (its backlinks, as its rail’s Connections lists them).',
    examples: ['mentioned:PAY-12', 'mentioned:PAY-12 -has:link'],
  },
  {
    name: 'is',
    group: 'state',
    hint: 'open, done, todo, inprogress, mine…',
    syntax: 'is:state',
    detail:
      'open (not done), done, todo, inprogress (by status category), mine (assigned to you), unassigned, watching. May be shortened: is:prog.',
    examples: ['is:open', '-is:done', 'is:watching'],
    values: IS_VALUES,
  },
  {
    name: 'has',
    group: 'state',
    hint: 'attachment, comment, description, epic, due…',
    syntax: 'has:thing',
    detail:
      'attachment, comment, description, assignee, epic, parent, label, due, link, subtask, worklog. May be shortened: has:att.',
    examples: ['has:attachment', 'is:open -has:comment'],
    values: HAS_VALUES,
  },
  {
    name: 'updated',
    group: 'dates',
    hint: 'Updated when: >7d, <2026-01-01, today',
    syntax: 'updated:when',
    detail: 'When it last changed in Jira.',
    examples: ['updated:>7d', 'updated:<2026-01-01'],
  },
  {
    name: 'created',
    group: 'dates',
    hint: 'Created when: >30d, 2026-10',
    syntax: 'created:when',
    detail: 'When it was created.',
    examples: ['created:>30d', 'created:2026-10'],
  },
  {
    name: 'due',
    group: 'dates',
    hint: 'Due when: <today, <+7d',
    syntax: 'due:when',
    detail: 'Its due date; issues without one never match.',
    examples: ['due:<today is:open', 'due:<+7d'],
  },
  {
    name: 'resolved',
    group: 'dates',
    hint: 'Resolved when: >7d',
    syntax: 'resolved:when',
    detail: 'When it was resolved.',
    examples: ['resolved:>7d'],
  },
];

/**
 * The operators in a line each, for a model reading a tool's description
 * (MCP `search_issues`).
 */
export function searchOperatorsText(): string {
  return SEARCH_OPERATORS.map(
    (spec) =>
      `${[spec.name, ...(spec.aliases ?? [])].map((n) => `${n}:`).join(' / ')} ${spec.detail} E.g. ${spec.examples.join(', ')}`,
  ).join('\n');
}

const BY_NAME = new Map<string, SearchOperatorSpec>(
  SEARCH_OPERATORS.flatMap((spec) =>
    [spec.name, ...(spec.aliases ?? [])].map((name) => [name, spec] as const),
  ),
);

/** The operator a typed name stands for (any case, aliases too). */
export function searchOperator(name: string): SearchOperatorSpec | undefined {
  return BY_NAME.get(name.toLowerCase());
}

/** How an operator reads in its row: its syntax, then its other names. */
export const searchOperatorLabel = (spec: SearchOperatorSpec) =>
  [spec.syntax, ...(spec.aliases ?? []).map((alias) => `${alias}:`)].join(
    ' · ',
  );

/** One part of a query. */
export type SearchTerm =
  | {
      kind: 'text';
      text: string;
      /** Typed in quotes: the words in this order. */
      phrase: boolean;
      negated: boolean;
    }
  | {
      kind: 'operator';
      name: SearchOperatorName;
      /** As typed, unquoted; '' while only `name:` is typed. */
      value: string;
      negated: boolean;
    };

export interface ParsedSearch {
  terms: SearchTerm[];
  /**
   * Whether the query ends in a word still being typed (no space or
   * closing quote after it): the last term's last word matches as a prefix.
   */
  typing: boolean;
}

// -word, -"a phrase", name:value, name:"a value", "a phrase", word. An
// unclosed quote runs to the end (still being typed).
const TOKEN = /(-)?(?:([A-Za-z]+):(?:"([^"]*)"?|(\S*))|"([^"]*)"?|(\S+))/g;

/** Reads a query into its terms. Unknown `name:` stays plain text (a URL). */
export function parseSearch(text: string): ParsedSearch {
  const terms: SearchTerm[] = [];
  for (const match of text.matchAll(TOKEN)) {
    const [whole, minus, name, quotedValue, bareValue, phrase, word] = match;
    const negated = !!minus;
    const spec = name ? searchOperator(name) : undefined;
    if (spec) {
      terms.push({
        kind: 'operator',
        name: spec.name,
        value: (quotedValue ?? bareValue ?? '').trim(),
        negated,
      });
    } else if (phrase !== undefined) {
      if (phrase.trim())
        terms.push({
          kind: 'text',
          text: phrase.trim(),
          phrase: true,
          negated,
        });
    } else {
      // A lone `-`, or `name:` that isn't an operator: plain text.
      const plain = word ?? (minus ? whole.slice(1) : whole);
      if (plain)
        terms.push({ kind: 'text', text: plain, phrase: false, negated });
    }
  }
  const typing = terms.length > 0 && /[^\s"]$/.test(text);
  return { terms, typing };
}

// JQL fields a search operator stands for (lower case), so a query written
// as JQL (`parent = PAY-7 AND status = "In progress"`) still finds.
const JQL_FIELDS: Record<string, SearchOperatorName> = {
  parent: 'parent',
  epic: 'epic',
  'epic link': 'epic',
  project: 'project',
  status: 'status',
  assignee: 'assignee',
  reporter: 'reporter',
  type: 'type',
  issuetype: 'type',
  priority: 'priority',
  labels: 'label',
  label: 'label',
  component: 'component',
  fixversion: 'version',
  summary: 'summary',
  description: 'description',
  comment: 'comment',
};

// field = value, field ~ value, field != value; the field may be quoted
// ("Epic Link"), the value quoted or a JQL function (currentUser()).
const JQL_CLAUSE =
  /(?:"([^"]+)"|([A-Za-z]+))\s*(!=|=|~)\s*("[^"]*"|'[^']*'|[A-Za-z]+\(\)|[^\s"'()]+)/g;

/**
 * A query written as JQL, read as operators: `parent = PAY-7 AND status =
 * "In progress"` is `parent:PAY-7 status:"In progress"`; `!=` negates,
 * `currentUser()` is `me`, `AND` and `ORDER BY …` go. Null when it holds
 * no clause with a field an operator stands for.
 */
export function jqlAsSearch(text: string): string | null {
  let read = false;
  const rewritten = text
    .replace(/\s+ORDER\s+BY\s+.*$/i, '')
    .replace(JQL_CLAUSE, (clause, quotedField, field, op, raw) => {
      const name = JQL_FIELDS[(quotedField ?? field).toLowerCase()];
      if (!name) return clause;
      read = true;
      const value = /^currentUser\(\)$/i.test(raw)
        ? 'me'
        : raw.startsWith("'")
          ? `"${raw.slice(1, -1)}"`
          : raw;
      return `${op === '!=' ? '-' : ''}${name}:${value}`;
    });
  if (!read) return null;
  return rewritten
    .replace(/\s+AND\s+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Whether the query uses any operator (so it isn't a key or plain words). */
export function hasSearchOperators(text: string): boolean {
  return parseSearch(text).terms.some((term) => term.kind === 'operator');
}

/** The plain words and phrases of a query, for highlighting what matched. */
export function searchFreeText(text: string): string {
  return parseSearch(text)
    .terms.flatMap((term) =>
      term.kind === 'text' && !term.negated ? [term.text] : [],
    )
    .join(' ');
}

/** Where the typed words must be: one place at a time. */
export type SearchScope = 'comment' | 'description' | 'summary';

/** Pills that take a person. */
export type PersonOperator = 'by' | 'from' | 'assignee' | 'mentions';

export interface PickedPerson {
  /** As the operator takes it: `me`, or the name. */
  value: string;
  /** As the pill shows it. */
  name: string;
}

/** The person pills, in the order they show and ⌫ takes them off. */
export const PERSON_OPERATORS: readonly PersonOperator[] = [
  'by',
  'from',
  'assignee',
  'mentions',
];

/**
 * ⌘P's search pills, picked instead of typed: where the words match, who,
 * and state. They only ever add operators to the query (`pillQuery`).
 */
export interface SearchPills {
  scope?: SearchScope;
  people: Partial<Record<PersonOperator, PickedPerson>>;
  notDone: boolean;
}

export const NO_PILLS: SearchPills = { people: {}, notDone: false };

/** Whether any pill is picked. */
export function hasPills(pills: SearchPills): boolean {
  return !!pills.scope || pills.notDone || Object.keys(pills.people).length > 0;
}

/** Pills as `is:open`, the rightmost last: what ⌫ takes off first. */
export function withoutLast(pills: SearchPills): SearchPills {
  if (pills.notDone) return { ...pills, notDone: false };
  const people = PERSON_OPERATORS.filter((id) => pills.people[id]);
  const last = people.at(-1);
  if (last) {
    const { [last]: _, ...rest } = pills.people;
    return { ...pills, people: rest };
  }
  return { ...pills, scope: undefined };
}

const quote = (value: string) =>
  /[\s"]/.test(value) ? `"${value.replace(/"/g, '')}"` : value;

/**
 * A term as typed back (the inverse of `parseSearch`), its plain words
 * scoped to `scope`.
 */
export function termText(term: SearchTerm, scope?: SearchScope): string {
  const minus = term.negated ? '-' : '';
  if (term.kind === 'operator') {
    return `${minus}${term.name}:${quote(term.value)}`;
  }
  const text = term.phrase ? `"${term.text}"` : term.text;
  return scope && !term.negated ? `${scope}:${text}` : `${minus}${text}`;
}

/**
 * Typed text as its plain words (`ana pop`) and the rest (operators,
 * negations), so a pill picked after typing takes the words as its value.
 */
export function splitWords(text: string): { words: string; rest: string } {
  const terms = parseSearch(text).terms;
  const isWord = (term: SearchTerm) => term.kind === 'text' && !term.negated;
  return {
    words: terms
      .filter(isWord)
      .map((term) => (term as { text: string }).text)
      .join(' '),
    rest: terms
      .filter((term) => !isWord(term))
      .map((term) => termText(term))
      .join(' '),
  };
}

/**
 * The query the pills and the typed text make: the pills' operators first
 * and the typed words last, so the word being typed still matches as a
 * prefix; with a scope, each plain word goes there (`comment:refresh
 * comment:tok`), so they may be anywhere in it, as plain words are.
 */
export function pillQuery(text: string, pills: SearchPills): string {
  const operators = [
    ...PERSON_OPERATORS.flatMap((id) => {
      const person = pills.people[id];
      return person ? [`${id}:${quote(person.value)}`] : [];
    }),
    ...(pills.notDone ? ['is:open'] : []),
  ];
  const typed = pills.scope
    ? parseSearch(text)
        .terms.map((term) => termText(term, pills.scope))
        .join(' ') + (/\s$/.test(text) ? ' ' : '')
    : text;
  return [...operators, typed].filter((part) => part.trim()).join(' ');
}

const SCOPES: readonly SearchScope[] = ['comment', 'description', 'summary'];

/**
 * A query read back into the text typed and the pills (`pillQuery`'s
 * inverse), so a search kept as a page (`search:by:me is:open chatti`)
 * opens with its pills picked: each person operator once (`me` as me,
 * `none` as nobody), `is:open`, and a scope when every plain word has the
 * same one. The rest stays text, as typed.
 */
export function queryPills(query: string): {
  text: string;
  pills: SearchPills;
} {
  const terms = parseSearch(query).terms;
  const pills: SearchPills = { people: {}, notDone: false };
  const rest: SearchTerm[] = [];
  for (const term of terms) {
    if (term.kind === 'operator' && !term.negated && term.value) {
      const name = term.name as string;
      if (
        (PERSON_OPERATORS as readonly string[]).includes(name) &&
        !pills.people[name as PersonOperator]
      ) {
        const value = term.value;
        pills.people[name as PersonOperator] = {
          value,
          name: value === 'none' ? 'nobody' : value,
        };
        continue;
      }
      if (name === 'is' && term.value === 'open' && !pills.notDone) {
        pills.notDone = true;
        continue;
      }
    }
    rest.push(term);
  }
  // One scope over every plain word: the scope pill, the words plain.
  const scoped = rest.filter(
    (term) =>
      term.kind === 'operator' &&
      !term.negated &&
      (SCOPES as readonly string[]).includes(term.name),
  );
  const plain = rest.some((term) => term.kind === 'text' && !term.negated);
  const scope = scoped[0]?.kind === 'operator' ? scoped[0].name : undefined;
  if (
    scope &&
    !plain &&
    scoped.every((term) => term.kind === 'operator' && term.name === scope)
  ) {
    pills.scope = scope as SearchScope;
    const text = rest
      .map((term) =>
        term.kind === 'operator' && term.name === scope
          ? termText({
              kind: 'text',
              text: term.value,
              phrase: /\s/.test(term.value),
              negated: false,
            })
          : termText(term),
      )
      .join(' ');
    return { text, pills };
  }
  return { text: rest.map((term) => termText(term)).join(' '), pills };
}

/** Picks a fixed value by what was typed: exact, else the first it starts. */
export function pickValue(
  values: readonly string[],
  typed: string,
): string | undefined {
  const value = typed.toLowerCase().replace(/[\s_-]/g, '');
  return (
    values.find((candidate) => candidate === value) ??
    (value
      ? values.find((candidate) => candidate.startsWith(value))
      : undefined)
  );
}

/** A time range, epoch ms: from `after` (inclusive) to `before` (exclusive). */
export interface TimeRange {
  after?: number;
  before?: number;
}

/** Local midnight of the day holding `time`, plus `days`. */
const midnightOf = (time: number, days = 0) =>
  dayStart(addDays(dayOf(time), days));

/** `time` moved to another day by `move`, at the same clock time. */
const sameClock = (time: number, move: (day: string) => string) =>
  atClock(move(dayOf(time)), clockSeconds(time)) + (time % 1000);

/** `[start, end)` of what a date value names, or a moment for relative ones. */
function span(value: string, now: number): [number, number] | null {
  const lower = value.toLowerCase();
  if (lower === 'today') return [midnightOf(now), midnightOf(now, 1)];
  if (lower === 'yesterday') return [midnightOf(now, -1), midnightOf(now)];
  if (lower === 'tomorrow') return [midnightOf(now, 1), midnightOf(now, 2)];
  // 7d, -7d: that long ago; +7d: that far ahead. Months and years by calendar.
  const relative = /^([+-]?)(\d+)([hdwmy])$/.exec(lower);
  if (relative) {
    const [, sign, count, unit] = relative;
    const amount = Number(count) * (sign === '+' ? 1 : -1);
    const at =
      unit === 'h'
        ? now + amount * HOUR_MS
        : sameClock(now, (day) =>
            unit === 'd' || unit === 'w'
              ? addDays(day, amount * (unit === 'w' ? 7 : 1))
              : addMonths(day, amount * (unit === 'y' ? 12 : 1)),
          );
    return [at, at];
  }
  const absolute = /^(\d{4})-(\d{1,2})(?:-(\d{1,2}))?$/.exec(lower);
  if (absolute) {
    const [, year, month, day] = absolute;
    const y = Number(year);
    const m = Number(month) - 1;
    if (day) {
      const d = Number(day);
      return [new Date(y, m, d).getTime(), new Date(y, m, d + 1).getTime()];
    }
    return [new Date(y, m, 1).getTime(), new Date(y, m + 1, 1).getTime()];
  }
  return null;
}

/**
 * The range a date operator's value names: `>X` after X, `>=X` from X,
 * `<X` before X, `<=X` up to X's end, `X` within X (a day or month) or,
 * for a relative X (7d), since then. Null when it can't be read (yet).
 */
export function searchTimeRange(value: string, now: number): TimeRange | null {
  const match = /^([<>]=?)?(.+)$/.exec(value.trim());
  if (!match) return null;
  const [, op, rest] = match;
  const found = span(rest, now);
  if (!found) return null;
  const [start, end] = found;
  const moment = start === end;
  switch (op) {
    case '>':
      return { after: end };
    case '>=':
      return { after: start };
    case '<':
      return { before: start };
    case '<=':
      return { before: end };
    default:
      if (!moment) return { after: start, before: end };
      return start <= now ? { after: start } : { after: now, before: start };
  }
}

/** What the palette can offer for the word being typed. */
export interface SearchSuggestion {
  /** The query with that word completed. */
  query: string;
  /** What it inserts (`comment:`, `is:open`). */
  label: string;
  hint: string;
}

/**
 * Completions for the last word of `text`: operator names it starts (two
 * letters at least), the values of an `is:` / `has:` being typed, or what
 * a bare `name:` takes. Empty once the word is complete or followed by a
 * space.
 */
export function searchSuggestions(text: string): SearchSuggestion[] {
  const word = /(-?)([A-Za-z]+)(:?)([A-Za-z]*)$/.exec(text);
  if (!word || (word.index > 0 && !/\s/.test(text[word.index - 1]))) return [];
  const [whole, minus, name, colon, typed] = word;
  const before = text.slice(0, text.length - whole.length);
  if (!colon) {
    if (name.length < 2) return [];
    const lower = name.toLowerCase();
    return SEARCH_OPERATORS.filter((spec) =>
      [spec.name, ...(spec.aliases ?? [])].some((n) => n.startsWith(lower)),
    ).map((spec) => ({
      query: `${before}${minus}${spec.name}:`,
      label: `${minus}${spec.name}:`,
      hint: spec.hint,
    }));
  }
  const spec = searchOperator(name);
  if (!spec) return [];
  // Just `comment:`: what it takes, until a value is typed.
  if (!spec.values) {
    return typed
      ? []
      : [{ query: text, label: `${minus}${spec.name}:`, hint: spec.hint }];
  }
  const lower = typed.toLowerCase();
  return spec.values
    .filter((value) => value.startsWith(lower) && value !== lower)
    .map((value) => ({
      query: `${before}${minus}${name}:${value} `,
      label: `${minus}${name}:${value}`,
      hint: spec.hint,
    }));
}
