import { addDays, isoDate, rangeDaysOn } from '../../shared/calendar';
import type { WorklogDraft } from '../../shared/data/models';
import { weekSummaryHeading } from '../../shared/week-view';
import { useWorklogsInView } from '../data/useWorklogs';
import { useLiveWorklogDrafts } from './useLiveWorklogDrafts';
import type { DetailHeaderTool } from '../presenters/InboxDetailHeaderPresenter';
import { acceptScope } from '../view-models/timesheetDraft';
import { useCalendarPrefs } from './useCalendarPrefs';
import { runCommand } from './useCommands';
import { useNow } from './useNow';
import { usePlatform } from './usePlatform';
import { useTimesheetSelection } from './useTimesheetSelection';
import { useWeekCursor } from './useWeekCursor';

/**
 * The Timesheet's drafts and timers' entries in view, and the ones Accept and
 * Discard take: the selection's when something is selected (`acceptScope`).
 */
export function useTimesheetDrafts() {
  const [cursor] = useWeekCursor();
  const now = useNow();
  const calendar = useCalendarPrefs();
  const { weekStartsOn } = calendar;
  const { logged, dates } = useWorklogsInView(
    cursor.range,
    cursor.date,
    weekStartsOn,
    calendar.workingDays,
  );
  const span = rangeDaysOn(cursor.range, cursor.date, weekStartsOn);
  const from = span[0];
  const to = addDays(span[span.length - 1], 1);
  const inView = (useLiveWorklogDrafts(from, to).data ?? []).filter((d) =>
    dates.includes(isoDate(new Date(d.startedAt))),
  );
  const [selection] = useTimesheetSelection();
  const heading = weekSummaryHeading(
    cursor.range,
    cursor.date,
    isoDate(new Date(now)),
    weekStartsOn,
  );
  const scope = acceptScope(inView, selection, heading);
  const accepting = new Set(scope.accept.ids);
  const drafts: WorklogDraft[] = inView.filter((d) => accepting.has(d.id));
  return { cursor, calendar, heading, logged, from, to, scope, drafts };
}

/** Accept and Discard on the Timesheet panel's toolbar, named for what they take. */
export function useTimesheetDraftTools(): DetailHeaderTool[] {
  const { scope, drafts } = useTimesheetDrafts();
  const { shortcutFor } = usePlatform();
  const none = drafts.length === 0;
  return [
    {
      icon: 'check',
      label: none ? 'Accept Drafts' : scope.accept.label,
      shortcut: shortcutFor('timesheet.acceptAllDrafts'),
      disabled: none,
      onClick: () => void runCommand('timesheet.acceptAllDrafts', undefined),
    },
    {
      icon: 'trash',
      label: none ? 'Discard Drafts' : scope.discard.label,
      shortcut: shortcutFor('timesheet.discardAllDrafts'),
      disabled: none,
      onClick: () => void runCommand('timesheet.discardAllDrafts', undefined),
    },
  ];
}
