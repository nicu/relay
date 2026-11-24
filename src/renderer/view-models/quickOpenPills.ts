// ⌘P's pills as a small state machine: what they show, what toggling one
// does, and what a key does while the keyboard is in them.

import {
  hasPills,
  splitWords,
  withoutLast,
  type PersonOperator,
  type PickedPerson,
  type SearchPills,
} from '../../shared/issue-search';
import type { TabFilter } from '../../shared/quick-open';
import { PERSON_PILLS, SCOPES } from './searchPills';

/** What the pills hold: the search's own, and the tab filter. */
export interface PillState {
  pills: SearchPills;
  filter: TabFilter;
}

/**
 * A pill's element id, in a place (⌘P's `quick-open`, the Search page's
 * `search`): the people menu drops from it.
 */
export const pillDomId = (id: string, place = 'quick-open') =>
  `${place}-pill-${id.replace(':', '-')}`;

/** The pills, in groups: where the words match, who, which issues. */
export function pillGroups({ pills, filter }: PillState): SearchPillView[][] {
  return [
    SCOPES.map((scope) => ({
      id: `scope:${scope.id}`,
      label: scope.label,
      selected: pills.scope === scope.id,
    })),
    PERSON_PILLS.map((pill) => {
      const person = pills.people[pill.id];
      return {
        id: `person:${pill.id}`,
        label: person ? `${pill.prefix} ${person.name}` : pill.label,
        selected: !!person,
        removable: !!person,
      };
    }),
    [
      { id: 'state:open', label: 'Not done', selected: pills.notDone },
      { id: 'tabs:open', label: 'In tabs', selected: filter === 'open' },
      { id: 'tabs:pinned', label: 'Pinned', selected: filter === 'pinned' },
    ],
  ];
}

/** The pills with a person pill set, or taken off. */
export function withPerson(
  pills: SearchPills,
  operator: PersonOperator,
  person?: PickedPerson,
): SearchPills {
  const { [operator]: _, ...rest } = pills.people;
  return {
    ...pills,
    people: person ? { ...rest, [operator]: person } : rest,
  };
}

/** Who a pick from the people menu is, as a pill takes it. */
export function pickedPerson(
  person: { id: string; name: string } | null,
  me: string | null,
): PickedPerson {
  if (person === null) return { value: 'none', name: 'nobody' };
  return person.id === me
    ? { value: 'me', name: 'me' }
    : { value: person.name, name: person.name };
}

/** What toggling a pill leads to. */
export type PillToggle =
  /** The new state, and the field's text when it changes. */
  | { state: PillState; query?: string }
  /** No words typed: who, from the people menu. */
  | { choose: PersonOperator };

export function togglePill(
  id: string,
  state: PillState,
  query: string,
): PillToggle {
  const { pills, filter } = state;
  const [kind, value] = id.split(':');
  if (kind === 'scope') {
    const scope = value as SearchPills['scope'];
    const next = pills.scope === scope ? undefined : scope;
    return { state: { filter, pills: { ...pills, scope: next } } };
  }
  if (kind === 'person') {
    const operator = value as PersonOperator;
    if (pills.people[operator]) {
      return { state: { filter, pills: withPerson(pills, operator) } };
    }
    // Words typed first are who: By with `ana` typed is by:ana.
    const typed = splitWords(query);
    if (!typed.words) return { choose: operator };
    const person = { value: typed.words, name: typed.words };
    return {
      state: { filter, pills: withPerson(pills, operator, person) },
      query: typed.rest && `${typed.rest} `,
    };
  }
  if (kind === 'state') {
    return { state: { filter, pills: { ...pills, notDone: !pills.notDone } } };
  }
  const next = value as TabFilter;
  return { state: { pills, filter: filter === next ? 'all' : next } };
}

/** What a key does to the pills. */
export type PillKeyStep =
  /** Not theirs: it goes on to the rows and the field. */
  | { kind: 'pass' }
  /** Back to the field and the rows; `typed` lets the key reach the field. */
  | { kind: 'leave'; typed?: boolean }
  | { kind: 'cursor'; id: string | undefined }
  | { kind: 'toggle'; id: string }
  /** ⌫ in an empty field took the last pill off. */
  | { kind: 'clear'; state: PillState }
  /** Theirs, and nothing happens. */
  | { kind: 'stay' };

export interface PillKeyPress {
  key: string;
  shiftKey: boolean;
  metaKey: boolean;
  ctrlKey: boolean;
  altKey: boolean;
}

/**
 * The pills by keyboard: Tab (⇧Tab) steps in at the first (last); in them
 * ← → move, ↵ or Space toggles, ⌫ takes one off, and ↓, Tab or Esc go back to
 * the results; typing goes back to the field.
 */
export function pillKeyStep(
  event: PillKeyPress,
  {
    cursor,
    state,
    query,
  }: { cursor: string | undefined; state: PillState; query: string },
): PillKeyStep {
  const plain = !event.metaKey && !event.ctrlKey && !event.altKey;
  const pills = pillGroups(state).flat();
  if (!cursor) {
    if (event.key === 'Tab' && plain) {
      return {
        kind: 'cursor',
        id: (event.shiftKey ? pills.at(-1) : pills[0])?.id,
      };
    }
    // ⌫ in an empty field: the last pill off.
    if (event.key === 'Backspace' && query === '' && plain) {
      if (hasPills(state.pills)) {
        return {
          kind: 'clear',
          state: { ...state, pills: withoutLast(state.pills) },
        };
      }
      if (state.filter !== 'all') {
        return { kind: 'clear', state: { ...state, filter: 'all' } };
      }
    }
    return { kind: 'pass' };
  }
  const index = pills.findIndex((pill) => pill.id === cursor);
  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      const next = (index + step + pills.length) % pills.length;
      return { kind: 'cursor', id: pills[next].id };
    }
    case 'Enter':
    case ' ':
      return { kind: 'toggle', id: cursor };
    case 'Backspace':
    case 'Delete':
      return pills[index]?.selected
        ? { kind: 'toggle', id: cursor }
        : { kind: 'stay' };
    case 'ArrowDown':
    case 'Tab':
    case 'Escape':
      return { kind: 'leave' };
    case 'ArrowUp':
      return { kind: 'stay' };
    default:
      // Typing: back to the field, the key typed there.
      return event.key.length === 1 && plain
        ? { kind: 'leave', typed: true }
        : { kind: 'pass' };
  }
}

/** A search pill: Comments, By Ana Pop ×, Not done. */
export interface SearchPillView {
  id: string;
  label: string;
  selected: boolean;
  /** Holds a value (a person): an × takes it off. */
  removable?: boolean;
}
