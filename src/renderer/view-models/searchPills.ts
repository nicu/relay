// ⌘P's search pills' labels: where the words match (Comments), who (By Ana
// Pop), and state (Not done). What they hold and the query they make are
// `SearchPills` and `pillQuery` (shared/issue-search.ts), so a typed
// `by:ana` and a By pill search the same way.

import {
  PERSON_OPERATORS,
  type PersonOperator,
  type SearchPills,
  type SearchScope,
} from '../../shared/issue-search';

export const SCOPES: { id: SearchScope; label: string }[] = [
  { id: 'comment', label: 'Comments' },
  { id: 'description', label: 'Description' },
  { id: 'summary', label: 'Summary' },
];

const PERSON_LABELS: Record<
  PersonOperator,
  { label: string; prefix: string; title: string }
> = {
  by: { label: 'By…', prefix: 'By', title: 'Comments by' },
  from: { label: 'From…', prefix: 'From', title: 'Anything by' },
  assignee: { label: 'Assignee…', prefix: 'Assigned to', title: 'Assigned to' },
  mentions: { label: 'Mentions…', prefix: 'Mentions', title: 'Mentioning' },
};

/** The person pills, in `PERSON_OPERATORS`' order. */
export const PERSON_PILLS: {
  id: PersonOperator;
  /** The pill before a person is picked: "By…". */
  label: string;
  /** Before the person's name once picked: "By Ana Pop". */
  prefix: string;
  /** The people list's title while picking. */
  title: string;
}[] = PERSON_OPERATORS.map((id) => ({ id, ...PERSON_LABELS[id] }));

/** The pills picked, as they read: Summary, By Ana Pop, Not done. */
export function pillNames(pills: SearchPills): string[] {
  return [
    ...SCOPES.filter((scope) => scope.id === pills.scope).map((s) => s.label),
    ...PERSON_PILLS.flatMap((pill) => {
      const person = pills.people[pill.id];
      return person ? [`${pill.prefix} ${person.name}`] : [];
    }),
    ...(pills.notDone ? ['Not done'] : []),
  ];
}
