// ⌘P's search pills: where the words match (Comments), who (By Ana Pop),
// and state (Not done), picked instead of typed. They only ever add
// operators to the query (shared/issue-search.ts), so a typed `by:ana` and
// a By pill search the same way.

import { parseSearch, type SearchTerm } from '../../shared/issue-search';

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

export interface SearchPills {
  scope?: SearchScope;
  people: Partial<Record<PersonOperator, PickedPerson>>;
  notDone: boolean;
}

export const NO_PILLS: SearchPills = { people: {}, notDone: false };

export const SCOPES: { id: SearchScope; label: string }[] = [
  { id: 'comment', label: 'Comments' },
  { id: 'description', label: 'Description' },
  { id: 'summary', label: 'Summary' },
];

export const PERSON_PILLS: {
  id: PersonOperator;
  /** The pill before a person is picked: "By…". */
  label: string;
  /** Before the person's name once picked: "By Ana Pop". */
  prefix: string;
  /** The people list's title while picking. */
  title: string;
}[] = [
  { id: 'by', label: 'By…', prefix: 'By', title: 'Comments by' },
  { id: 'from', label: 'From…', prefix: 'From', title: 'Anything by' },
  {
    id: 'assignee',
    label: 'Assignee…',
    prefix: 'Assigned to',
    title: 'Assigned to',
  },
  {
    id: 'mentions',
    label: 'Mentions…',
    prefix: 'Mentions',
    title: 'Mentioning',
  },
];

export function hasPills(pills: SearchPills): boolean {
  return !!pills.scope || pills.notDone || Object.keys(pills.people).length > 0;
}

/** Pills as `is:open`, the rightmost last: what ⌫ takes off first. */
export function withoutLast(pills: SearchPills): SearchPills {
  if (pills.notDone) return { ...pills, notDone: false };
  const people = PERSON_PILLS.map((p) => p.id).filter((id) => pills.people[id]);
  const last = people.at(-1);
  if (last) {
    const { [last]: _, ...rest } = pills.people;
    return { ...pills, people: rest };
  }
  return { ...pills, scope: undefined };
}

const quote = (value: string) =>
  /[\s"]/.test(value) ? `"${value.replace(/"/g, '')}"` : value;

/** A term as typed back, its plain words scoped to `scope`. */
function termText(term: SearchTerm, scope?: SearchScope): string {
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
    ...PERSON_PILLS.flatMap(({ id }) => {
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
