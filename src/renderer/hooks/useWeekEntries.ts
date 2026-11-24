import { commandEntry } from '../view-models/commandEntry';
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
    // A timer's entry: its own menu. A draft's: it, then every draft on its
    // day. A worklog's: its issue's, then for the selection it's in, else
    // for it.
    onEntryMenu: (entry: Entry, at: { x: number; y: number } | Element) => {
      // A timer's entry (docs/plans/playbooks.md › Timers): the issue's time
      // for the day, accepted (rounded, checked against the day's hours),
      // edited, added to or deleted.
      if (isWorklogDraft(entry) && entry.timer) {
        const key = entry.issueKey;
        void openMenu(
          [
            { header: `${key} · timer` },
            ...(entry.timer.runningSince === null
              ? [
                  commandEntry(
                    'timesheet.acceptDrafts',
                    () =>
                      void runCommand('timesheet.acceptDrafts', {
                        ids: [entry.id],
                      }),
                    { label: 'Accept' },
                  ),
                ]
              : []),
            commandEntry(
              'timesheet.editDraft',
              () => void runCommand('timesheet.editDraft', { draft: entry }),
              { label: 'Edit timer…' },
            ),
            commandEntry(
              'timers.addTime',
              () => void runCommand('timers.addTime', { key }),
              { label: 'Add time…' },
            ),
            { separator: true },
            commandEntry(
              'issues.open',
              () => void runCommand('issues.open', { key }),
              { label: 'Open issue' },
            ),
            { separator: true },
            commandEntry(
              'worklogs.delete',
              () => void runCommand('worklogs.delete', { ids: [entry.id] }),
              { label: 'Delete timer' },
            ),
          ],
          at,
        );
        return;
      }
      if (isWorklogDraft(entry)) {
        const sameDay = draftsOn(drafts, [entryDay(entry)]);
        void openMenu(draftEntries(entry, sameDay), at);
        return;
      }
      const ids = selection.has(entry.id) ? [...selection] : [entry.id];
      void worklogMenu(entry, ids, at);
    },
    // One worklog, draft or timer opens to edit (double-click, Enter);
    // several, their issues.
    onActivate: (chosen: Entry[]) => {
      const [first] = chosen;
      if (chosen.length > 1 || !first) {
        openIssues(entryIssues(chosen), 'browser');
      } else if (isWorklogDraft(first)) {
        void runCommand('timesheet.editDraft', { draft: first });
      } else {
        void runCommand('worklogs.edit', { worklog: first });
      }
    },
  };
}
