import { addMonths, isoDate, startOfMonth } from '../../shared/calendar';
import { useMutation } from '../data/useMutation';
import { useCommandHandler } from './useCommands';
import { useWeekCursor } from './useWeekCursor';

/**
 * `timesheet.generate` (⇧⌘G, ⌘K: This Month, Last Month, the Timesheet's
 * month): drafts for the month, then the Timesheet shows it. Handled by the
 * window frame, so it runs from any page.
 */
export function useTimesheetCommands(showTimesheet: () => void) {
  const generate = useMutation('worklogDraftsGenerate');
  const [, setCursor] = useWeekCursor();
  useCommandHandler('timesheet.generate', async (params) => {
    const today = isoDate(new Date());
    const from =
      params?.month === 'last'
        ? addMonths(startOfMonth(today), -1)
        : startOfMonth(params?.month ?? today);
    await generate.run({ from, to: addMonths(from, 1) });
    setCursor({ range: 'month', date: from });
    showTimesheet();
  });
}
