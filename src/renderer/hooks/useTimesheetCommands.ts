import { isoDate, monthRange } from '../../shared/calendar';
import { useMutation } from '../data/useMutation';
import { cleanIpcError } from '../view-models/ipcError';
import { runCommand, useCommandHandler } from './useCommands';
import { useWeekCursor } from './useWeekCursor';

/**
 * `timesheet.generate` (⇧⌘G, ⌘K: This Month, Last Month; Generate Drafts on
 * the Timesheet): drafts for a month, then the Timesheet shows it; or for
 * the day or week the Timesheet shows, which it keeps showing. Handled by
 * the window frame, so it runs from any page.
 */
export function useTimesheetCommands(showTimesheet: () => void) {
  const generate = useMutation('worklogDraftsGenerate');
  const [, setCursor] = useWeekCursor();
  // A failure says so: generating never fails silently.
  const failed = (error: string | undefined) => {
    if (error)
      void runCommand('app.toast', {
        message: `Couldn’t generate drafts: ${cleanIpcError(error)}`,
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
}
