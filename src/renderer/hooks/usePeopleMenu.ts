import { createElement } from 'react';
import { Avatar } from '../primitives';
import { runCommand } from './useCommands';
import type { MenuEntry, MenuOptions } from './useContextMenu';
import { useStore } from './useStore';
import type { Person } from '../../shared/data/models';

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
    const known = await runCommand('people.search', { query: '', limit: 10 });
    const row = (person: Person): MenuEntry => ({
      label: person.id === me?.id ? `${person.name} (you)` : person.name,
      lead: createElement(Avatar, {
        name: person.name,
        src: person.avatarUrl,
        size: 'sm',
      }),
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
                lead: createElement(Avatar, {
                  name: nobody,
                  size: 'sm',
                  empty: true,
                }),
                checked: current === null,
                run: () => pick(null),
              },
            ]
          : []),
        { separator: true },
        ...(known ?? []).filter((person) => person.id !== me?.id).map(row),
      ],
      options: {
        label,
        search: 'Find someone…',
        find: async (query) =>
          ((await runCommand('people.search', { query, limit: 12 })) ?? []).map(
            row,
          ),
      },
    };
  };
}
