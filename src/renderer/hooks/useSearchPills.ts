import { useState, type KeyboardEvent } from 'react';
import type { TabFilter } from '../../shared/quick-open';
import {
  pickedPerson,
  pillDomId,
  pillGroups,
  pillKeyStep,
  togglePill,
  withPerson,
  type PillState,
} from '../view-models/quickOpenPills';
import {
  NO_PILLS,
  type PersonOperator,
  type SearchPills,
} from '../../shared/issue-search';
import { PERSON_PILLS } from '../view-models/searchPills';
import { useContextMenu } from './useContextMenu';
import { usePeopleMenu } from './usePeopleMenu';
import { useStore } from './useStore';

/**
 * The search pills (⌘P's, the Search page's): what's picked, the one the
 * keyboard is on (⌘P's focus stays in the field, as for the rows), and
 * what toggling one does to the search. `place` names their elements
 * (`pillDomId`), so the people menu drops from this place's pill.
 */
export function useSearchPills({
  query,
  setQuery,
  clearActive,
  place = 'quick-open',
  initial = NO_PILLS,
  initialFilter = 'all',
}: {
  query: string;
  setQuery: (query: string) => void;
  /** The active row starts over: the rows are about to change. */
  clearActive: () => void;
  place?: string;
  /** The pills it opens with (a kept search's). */
  initial?: SearchPills;
  /** The tab filter it opens with (the Search page's, kept per window). */
  initialFilter?: TabFilter;
}) {
  const connection = useStore('jira.connection');
  const me = connection.status === 'connected' ? connection.account.id : null;
  const peopleMenu = usePeopleMenu();
  const openMenu = useContextMenu();
  const [pills, setPills] = useState<SearchPills>(initial);
  const [filter, setFilter] = useState<TabFilter>(initialFilter);
  const [cursor, setCursor] = useState<string>();
  const state: PillState = { pills, filter };

  const apply = (next: PillState) => {
    setPills(next.pills);
    setFilter(next.filter);
  };

  // No words typed: who, from the people menu (as an assignee's), under the
  // pill.
  const choosePerson = async (operator: PersonOperator) => {
    const pill = PERSON_PILLS.find((p) => p.id === operator)!;
    const menu = await peopleMenu({
      label: pill.title,
      nobody: operator === 'assignee' ? 'Unassigned' : undefined,
      pick: (person) =>
        setPills(withPerson(pills, operator, pickedPerson(person, me))),
    });
    void openMenu(
      menu.entries,
      document.getElementById(pillDomId(`person:${operator}`, place)) ??
        undefined,
      menu.options,
    );
  };

  const toggle = (id: string) => {
    clearActive();
    const outcome = togglePill(id, state, query);
    if ('choose' in outcome) {
      void choosePerson(outcome.choose);
      return;
    }
    apply(outcome.state);
    if (outcome.query !== undefined) setQuery(outcome.query);
  };

  /** Runs before the rows' keys; true when the pills took the key. */
  const onKey = (event: KeyboardEvent<HTMLInputElement>) => {
    const step = pillKeyStep(event, { cursor, state, query });
    switch (step.kind) {
      case 'pass':
        return false;
      case 'leave':
        setCursor(undefined);
        if (step.typed) return false;
        break;
      case 'cursor':
        setCursor(step.id);
        break;
      case 'toggle':
        toggle(step.id);
        break;
      case 'clear':
        apply(step.state);
        clearActive();
        break;
    }
    event.preventDefault();
    return true;
  };

  return {
    pills,
    filter,
    cursor,
    groups: pillGroups(state),
    toggle,
    onKey,
    leave: () => setCursor(undefined),
    /** The pills a kept search opens with (the Search page's `queryPills`). */
    restore: (next: SearchPills, nextFilter: TabFilter = 'all') => {
      setPills(next);
      setFilter(nextFilter);
      setCursor(undefined);
    },
    domId: (id: string) => pillDomId(id, place),
    reset: () => {
      setPills(NO_PILLS);
      setFilter('all');
      setCursor(undefined);
    },
  };
}
