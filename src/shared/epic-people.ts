// The people on an epic (its issues' assignees) and the epic page's filter
// by them. See docs/epic-page.md › People filter.

import type { EpicChild } from './data/queries';

/** The filter's id for issues nobody is assigned. */
export const UNASSIGNED = 'none';

/** Someone with issues in the epic, or Unassigned (`UNASSIGNED`). */
export interface EpicPerson {
  id: string;
  name: string;
  avatarUrl?: string;
  isMe: boolean;
  /** Their issues in the epic. */
  count: number;
}

/** Whose an issue is, as the filter knows it. */
const ownerOf = (child: EpicChild) => child.assigneeId ?? UNASSIGNED;

/**
 * The epic's people: you first, then the most issues first (then by name),
 * Unassigned last.
 */
export function epicPeople(children: readonly EpicChild[]): EpicPerson[] {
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
  const rank = (person: EpicPerson) =>
    person.isMe ? 0 : person.id === UNASSIGNED ? 2 : 1;
  return [...people.values()].sort(
    (a, b) =>
      rank(a) - rank(b) || b.count - a.count || a.name.localeCompare(b.name),
  );
}

/** The issues of the chosen people; all of them when none is chosen. */
export function byPeople<T extends EpicChild>(
  children: readonly T[],
  chosen: readonly string[],
): T[] {
  if (chosen.length === 0) return [...children];
  const ids = new Set(chosen);
  return children.filter((child) => ids.has(ownerOf(child)));
}
