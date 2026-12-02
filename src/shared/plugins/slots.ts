// The places a plugin may fill (docs/plugins.md › Slots). A slot says what the
// app draws there and what it hands the command a contribution runs: its
// context, explicit targets, so the command also runs without a window.

import type { CalendarRange } from '../calendar';

export interface PluginSlotContexts {
  /**
   * The Timesheet's header: a tool button that folds into ⋯. `days` are the
   * dates the view shows (YYYY-MM-DD): the day; the week's working days
   * plus any other day with a worklog; or every day of the month.
   */
  'timesheet.header': { range: CalendarRange; date: string; days: string[] };
  /**
   * Beside an issue's status, wherever it shows (the issue's header and
   * Details, the peek, the hover preview, an epic's page): a small button,
   * on the statuses its contribution names (`when.statuses`).
   */
  'issue.status': { key: string; statusId: string; status: string };
}

export type PluginSlotId = keyof PluginSlotContexts;

/** Every slot, with a line on what it draws. */
export const PLUGIN_SLOTS: Record<PluginSlotId, string> = {
  'timesheet.header': 'A button in the Timesheet’s header',
  'issue.status': 'A button beside an issue’s status',
};

/** `HeaderItem` priorities: below the header's own buttons (0) for `low`. */
export const HEADER_PRIORITY = { low: -10, normal: 0, high: 10 } as const;
