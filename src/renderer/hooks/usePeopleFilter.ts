import { useStore } from './useStore';
import { useCommandHandler } from './useCommands';
import { useIssueFilters } from './useIssueFilters';

/**
 * Whose issues a view shows (an epic's page, a project's): the people
 * chosen (account ids, or `none` for unassigned), its filters' `assignee`
 * (`issues.filters`, kept per view across launches, each change undoable).
 * Runs the filter's commands while the page is shown: a face's toggle, ⌥M
 * only mine, clear (`enabled`: the view filters by people).
 */
export function usePeopleFilter(viewId: string, enabled = true) {
  const { filters, set } = useIssueFilters(viewId);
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

  useCommandHandler('epic.togglePerson', ({ id }) => toggle(id), enabled);
  useCommandHandler('epic.clearPeople', clear, enabled && chosen.length > 0);
  useCommandHandler('epic.onlyMine', onlyMine, enabled && !!me);

  return { chosen, me, toggle, clear, onlyMine };
}
