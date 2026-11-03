// The people on an epic (its issues' assignees) and the epic page's filter
// by them. See docs/epic-page.md › People filter.

import type { Issue, IssuePerson } from './data/models';

/** The filter's id for issues nobody is assigned. */
export const UNASSIGNED = 'none';

/** Someone with issues in the epic, or Unassigned (`UNASSIGNED`). */
export interface EpicPerson extends IssuePerson {
  /** Their issues in the epic. */
  count: number;
}

/** What the people are read from: an epic's issues, a project's. */
type Owned = Pick<Issue, 'assigneeId' | 'assignee'>;

/** Whose an issue is, as the filter knows it. */
const ownerOf = (child: Owned) => child.assigneeId ?? UNASSIGNED;

/**
 * The epic's people: you first, then the most issues first (then by name),
 * Unassigned last, always (0 when every issue has someone), so the filter
 * can pick it before an issue is.
 */
export function epicPeople(children: readonly Owned[]): EpicPerson[] {
  const people = new Map<string, EpicPerson>();
  for (const child of children) {
    const id = ownerOf(child);
    const found = people.get(id);
    if (found) {
      found.count += 1;
      continue;
    }
    people.set(id, {
      id,
      name:
        id === UNASSIGNED
          ? 'Unassigned'
          : (child.assignee?.name ?? child.assigneeId ?? id),
      avatarUrl: child.assignee?.avatarUrl,
      isMe: !!child.assignee?.isMe,
      count: 1,
    });
  }

  if (!people.has(UNASSIGNED))
    people.set(UNASSIGNED, {
      id: UNASSIGNED,
      name: 'Unassigned',
      isMe: false,
      count: 0,
    });
  const rank = (person: EpicPerson) =>
    person.isMe ? 0 : person.id === UNASSIGNED ? 2 : 1;
  return [...people.values()].sort(
    (a, b) =>
      rank(a) - rank(b) || b.count - a.count || a.name.localeCompare(b.name),
  );
}
