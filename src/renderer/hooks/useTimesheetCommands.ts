import { addMonths, isoDate, startOfMonth } from '../../shared/calendar';
import { useMutation } from '../data/useMutation';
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
        message: `Couldn’t generate drafts: ${error.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`,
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
    const today = isoDate(new Date());
    const from =
      params?.month === 'last'
        ? addMonths(startOfMonth(today), -1)
        : startOfMonth(params?.month ?? today);
    if (failed(await generate.run({ from, to: addMonths(from, 1) }))) return;
    setCursor({ range: 'month', date: from });
    showTimesheet();
  });
}
