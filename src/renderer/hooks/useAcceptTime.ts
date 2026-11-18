import type { CommandParams } from '../../shared/commands';
import { overtimeMessage } from '../../shared/timesheet';
import { runCommand } from './useCommands';
import { useWeekCursor } from './useWeekCursor';

/**
 * Accepting drafts and timers' entries (docs/plans/playbooks.md › Timers):
 * `timesheet.accept` rounds and checks them; a day it would take past its
 * working hours shows on the Timesheet (its range kept, on that day), and a
 * toast offers to log the overtime, or the user resizes and accepts again.
 */
export function useAcceptTime() {
  const [, setCursor] = useWeekCursor();
  return async (params: CommandParams<'timesheet.accept'>) => {
    const result = await runCommand('timesheet.accept', params);
    if (result?.state !== 'over') return result;
    void runCommand('nav.timesheet', undefined);
    setCursor({ date: result.days[0].day });
    void runCommand('app.toast', {
      message: overtimeMessage(result.days),
      sticky: true,
      action: {
        label: 'Log Overtime',
        command: 'timesheet.accept',
        params: { ...params, overtime: true },
      },
    });
    return result;
  };
}
