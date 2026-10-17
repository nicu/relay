import { useStore } from './useStore';
import { useCommandHandler } from './useCommands';
import { usePersistentState } from './usePersistentState';

/**
 * Whose issues an epic's page shows: the people chosen (account ids, or
 * `none` for unassigned), kept per epic across launches. Runs the filter's
 * commands while the page is shown: a face's toggle, ⌥M only mine, clear.
 */
export function useEpicPeopleFilter(epicKey: string) {
  const [byEpic, setByEpic] = usePersistentState<Record<string, string[]>>(
    'jiraAssistant.epic.people',
    {},
  );
  const chosen = byEpic[epicKey] ?? [];
  const connection = useStore('jira.connection');
  const me = connection?.status === 'connected' ? connection.account.id : null;

  const set = (next: string[]) =>
    setByEpic((current) => {
      const { [epicKey]: _dropped, ...rest } = current;
      return next.length > 0 ? { ...rest, [epicKey]: next } : rest;
    });
  const toggle = (id: string) =>
    set(
      chosen.includes(id)
        ? chosen.filter((other) => other !== id)
        : [...chosen, id],
    );
  const clear = () => set([]);
  const onlyMine = () =>
    me && set(chosen.length === 1 && chosen[0] === me ? [] : [me]);

  useCommandHandler('epic.togglePerson', ({ id }) => toggle(id));
  useCommandHandler('epic.clearPeople', clear, chosen.length > 0);
  useCommandHandler('epic.onlyMine', onlyMine, !!me);

  return { chosen, toggle, clear, onlyMine };
}
