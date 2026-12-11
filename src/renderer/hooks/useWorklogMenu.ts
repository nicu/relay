import type { Worklog } from '../../shared/data/models';
import { commandEntry } from '../view-models/commandEntry';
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
  commandEntry(
    'worklogs.edit',
    () => void runCommand('worklogs.edit', { id: worklog.id }),
    {
      enabled: ids.length === 1,
    },
  ),
  // Delete apart: it can't be had back by a misclick's neighbour.
  { separator: true },
  commandEntry(
    'worklogs.delete',
    () => void runCommand('worklogs.delete', { ids }),
    {
      ...(ids.length > 1 ? { label: `Delete ${ids.length} worklogs` } : {}),
      accelerator: deleteKey,
    },
  ),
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
          acceleratorFor('worklogs.delete'),
        ),
      }),
      at,
    );
}
