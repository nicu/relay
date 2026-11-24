import type { MenuEntry, MenuOptions } from './useContextMenu';
import { useStore } from './useStore';
import type { Person } from '../../shared/data/models';
import { searchPeople } from '../data/jiraReads';
import { personLead } from '../view-models/menuLeads';

export type { Person };

/**
 * The people menu (an issue's assignee or reporter, ⌘P's By…): you, a
 * "nobody" row when it takes one (Unassigned), then the people the app
 * knows, most seen first; typing finds anyone in Jira.
 */
export function usePeopleMenu() {
  const connection = useStore('jira.connection');
  const me = connection?.status === 'connected' ? connection.account : null;

  return async ({
    label,
    current,
    nobody,
    pick,
  }: {
    label: string;
    /** Whose row is checked; `null` checks the `nobody` row. */
    current?: string | null;
    /** The row for nobody (Unassigned), when it takes one. */
    nobody?: string;
    pick: (person: Person | null) => void;
  }): Promise<{ entries: MenuEntry[]; options: MenuOptions }> => {
    const known = await searchPeople('', 10);
    const row = (person: Person): MenuEntry => ({
      label: person.id === me?.id ? `${person.name} (you)` : person.name,
      lead: personLead(person),
      checked: current !== undefined && person.id === current,
      run: () => pick(person),
    });
    return {
      entries: [
        ...(me ? [row(me)] : []),
        ...(nobody
          ? [
              {
                label: nobody,
                lead: personLead({ name: nobody }, { empty: true }),
                checked: current === null,
                run: () => pick(null),
              },
            ]
          : []),
        { separator: true },
        ...known.filter((person) => person.id !== me?.id).map(row),
      ],
      options: {
        label,
        search: 'Find someone…',
        find: async (query) => (await searchPeople(query, 12)).map(row),
      },
    };
  };
}
