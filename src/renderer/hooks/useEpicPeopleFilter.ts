import { useStore } from './useStore';
import { useCommandHandler } from './useCommands';
import { useIssueFilters } from './useIssueFilters';

/**
 * Whose issues an epic's page shows: the people chosen (account ids, or
 * `none` for unassigned), its filters' `assignee` (`issues.filters`, kept
 * per epic across launches, each change undoable). Runs the filter's
 * commands while the page is shown: a face's toggle, ⌥M only mine, clear.
 */
export function useEpicPeopleFilter(epicKey: string) {
  const { filters, set } = useIssueFilters(`epic:${epicKey}`);
  const chosen = filters.assignee ?? [];
  const connection = useStore('jira.connection');
  const me = connection?.status === 'connected' ? connection.account.id : null;

  const toggle = (id: string) =>
    set(
      'assignee',
      chosen.includes(id)
        ? chosen.filter((other) => other !== id)
        : [...chosen, id],
    );
  const clear = () => set('assignee', []);
  const onlyMine = () =>
    me && set('assignee', chosen.length === 1 && chosen[0] === me ? [] : [me]);

  useCommandHandler('epic.togglePerson', ({ id }) => toggle(id));
  useCommandHandler('epic.clearPeople', clear, chosen.length > 0);
  useCommandHandler('epic.onlyMine', onlyMine, !!me);

  return { chosen, me, toggle, clear, onlyMine };
}
