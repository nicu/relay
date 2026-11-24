import type { Worklog } from '../../shared/data/models';
import { runCommand } from './useCommands';
import { useContextMenu, type MenuEntry } from './useContextMenu';
import { useIssueFieldMenus } from './useIssueFieldMenus';
import { issueMenu, useIssueEntries } from './useIssueLinks';
import { usePlatform } from './usePlatform';

/**
 * What a logged worklog of the user's offers: editing it, one at a time, and
 * deleting `ids` (it, or the selection it's in).
 */
export const ownWorklogEntries = (
  worklog: Worklog,
  ids: string[] = [worklog.id],
  deleteKey?: string,
): MenuEntry[] => [
  {
    label: 'Edit worklog…',
    enabled: ids.length === 1,
    run: () => void runCommand('worklog.edit', { worklog }),
  },
  {
    label: ids.length > 1 ? `Delete ${ids.length} Worklogs` : 'Delete Worklog',
    accelerator: deleteKey,
    run: () => void runCommand('worklog.delete', { ids }),
  },
];

/** A logged calendar block's menu: its issue's, then the worklog's own. */
export function useWorklogMenu() {
  const { acceleratorFor } = usePlatform();
  const entriesFor = useIssueEntries();
  const { fieldEntries } = useIssueFieldMenus();
  const openMenu = useContextMenu();
  return (
    worklog: Worklog,
    ids: string[],
    at: { x: number; y: number } | Element,
  ) =>
    openMenu(
      issueMenu(worklog.issueKey, entriesFor(worklog.issueKey), {
        fields: fieldEntries(worklog.issueKey),
        actions: ownWorklogEntries(
          worklog,
          ids,
          acceleratorFor('worklog.delete'),
        ),
      }),
      at,
    );
}
