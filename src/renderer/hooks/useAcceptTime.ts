import { useCallback } from 'react';
import type { CommandParams } from '../../shared/commands';
import { overtimeMessage } from '../../shared/timesheet';
import { runCommand } from './useCommands';
import { useWeekCursor } from './useWeekCursor';

/**
 * Accepting drafts and timers' entries (docs/plans/playbooks.md › Timers):
 * `timesheet.acceptDrafts` rounds and checks them; a day it would take past its
 * working hours shows on the Timesheet (its range kept, on that day), and a
 * dialog offers to log the overtime, or the user resizes and accepts again.
 */
export function useAcceptTime() {
  const [, setCursor] = useWeekCursor();
  return useCallback(
    async (params: CommandParams<'timesheet.acceptDrafts'>) => {
      const result = await runCommand('timesheet.acceptDrafts', params);
      if (result?.state !== 'over') return result;
      void runCommand('nav.timesheet', undefined);
      setCursor({ date: result.days[0].day });
      // A choice: its dialog, until answered.
      void runCommand('notify.post', {
        key: 'timesheet:overtime',
        title: 'Log overtime?',
        body: overtimeMessage(result.days),
        open: { id: 'nav.timesheet' },
        actions: [
          {
            label: 'Log overtime',
            call: {
              id: 'timesheet.acceptDrafts',
              params: { ...params, overtime: true },
            },
          },
        ],
        when: 'unfocused',
        sticky: true,
        history: false,
      });
      return result;
    },
    [setCursor],
  );
}
