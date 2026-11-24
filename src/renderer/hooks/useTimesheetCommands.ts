import { isoDate, monthRange } from '../../shared/calendar';
import { isRunning } from '../../shared/timers';
import { useMutation } from '../data/useMutation';
import { cleanIpcError } from '../lib/ipcError';
import { runCommand, useCommandHandler } from './useCommands';
import { revealEntry } from './useRevealEntry';
import { useStore } from './useStore';
import { useTimesheetSelection } from './useTimesheetSelection';
import { useWeekCursor } from './useWeekCursor';

/**
 * `timesheet.generate`, Create Drafts (⇧⌘G, ⌘K: This Month, Last Month; the
 * Timesheet's Drafts menu): the gaps of the working days filled from
 * activity, around timers' entries (docs/plans/playbooks.md › Timers). For a
 * month, the Timesheet then shows it; for the day or week it shows, it
 * keeps showing. Handled by the window frame, so it runs from any page.
 */
export function useTimesheetCommands(showTimesheet: () => void) {
  const generate = useMutation('worklogDraftsGenerate');
  const [, setCursor] = useWeekCursor();
  // A failure says so: creating drafts never fails silently.
  const failed = (error: string | undefined) => {
    if (error)
      void runCommand('app.toast', {
        message: `Couldn’t create drafts: ${cleanIpcError(error)}`,
      });
    return !!error;
  };
  useCommandHandler('timesheet.generate', async (params) => {
    if (params && 'from' in params) {
      if (failed(await generate.run({ from: params.from, to: params.to })))
        return;
      showTimesheet();
      return;
    }
    const range = monthRange(params?.month, isoDate(new Date()));
    if (failed(await generate.run(range))) return;
    setCursor({ range: 'month', date: range.from });
    showTimesheet();
  });

  // Show in Timesheet (a timer row's menu, ⌘K): the day of the issue's
  // timer, the range kept, its entry selected and scrolled into view.
  const [, setSelection] = useTimesheetSelection();
  const { entries } = useStore('timers');
  useCommandHandler('timers.show', (params) => {
    const key = params?.key;
    const entry = entries
      .filter((one) => !key || one.issueKey === key)
      .sort((a, b) => Number(isRunning(b)) - Number(isRunning(a)))[0];
    if (!entry) {
      void runCommand('app.toast', {
        message: key ? `${key} has no timer today.` : 'No timer today.',
      });
      return;
    }
    setCursor({ date: entry.day });
    setSelection(new Set([entry.id]));
    revealEntry(entry.id);
    showTimesheet();
  });
}
