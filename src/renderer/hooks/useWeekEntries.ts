import {
  isWorklogDraft,
  type Worklog,
  type WorklogDraft,
} from '../../shared/data/models';
import { draftsOn, entryDay, entryIssues } from '../../shared/week-view';
import { openIssues } from './openIssues';
import { runCommand } from './useCommands';
import { useContextMenu } from './useContextMenu';
import { useDraftMenus } from './useDraftMenus';
import { useWorklogMenu } from './useWorklogMenu';

type Entry = Worklog | WorklogDraft;

/** What a calendar entry does: its menu, and opening it. */
export function useWeekEntries(
  drafts: WorklogDraft[],
  selection: ReadonlySet<string>,
) {
  const { draftEntries } = useDraftMenus();
  const openMenu = useContextMenu();
  const worklogMenu = useWorklogMenu();

  return {
    // A draft's menu: it, then every draft on its day. A worklog's: its
    // issue's, then for the selection it's in, else for it.
    onEntryMenu: (entry: Entry, at: { x: number; y: number } | Element) => {
      if (isWorklogDraft(entry)) {
        const sameDay = draftsOn(drafts, [entryDay(entry)]);
        void openMenu(draftEntries(entry, sameDay), at);
        return;
      }
      const ids = selection.has(entry.id) ? [...selection] : [entry.id];
      void worklogMenu(entry, ids, at);
    },
    // One worklog or draft opens to edit (double-click, Enter); several,
    // their issues.
    onActivate: (chosen: Entry[]) => {
      const [first] = chosen;
      if (chosen.length > 1 || !first) {
        openIssues(entryIssues(chosen), 'browser');
      } else if (isWorklogDraft(first)) {
        void runCommand('timesheet.editDraft', { draft: first });
      } else {
        void runCommand('worklog.edit', { worklog: first });
      }
    },
  };
}
