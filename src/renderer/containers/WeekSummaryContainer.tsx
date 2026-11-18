import {
  addDays,
  countWorkingDays,
  formatDuration,
  isoDate,
  rangeDaysOn,
  weekDaysOn,
  workingDaysInMonth,
} from '../../shared/calendar';
import { epicTone } from '../../shared/workflow';
import { generateParams } from '../../shared/timesheet';
import { weekSummaryHeading } from '../../shared/week-view';
import {
  useWorklogDrafts,
  useWorklogDraftsStatus,
  useWorklogsInView,
} from '../data/useWorklogs';
import { runCommand } from '../hooks/useCommands';
import { useTimesheetSelection } from '../hooks/useTimesheetSelection';
import { acceptScope } from '../view-models/timesheetDraft';
import { usePlatform } from '../hooks/usePlatform';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useNow } from '../hooks/useNow';
import { useWeekCursor } from '../hooks/useWeekCursor';
import {
  WeekSummaryPresenter,
  type SummaryRow,
} from '../presenters/WeekSummaryPresenter';

/** The side panel on the Timesheet: time logged in view, by epic. */
export function WeekSummaryContainer() {
  const [cursor] = useWeekCursor();
  const now = useNow();
  const calendar = useCalendarPrefs();
  const { weekStartsOn } = calendar;
  const { shown, logged, dates } = useWorklogsInView(
    cursor.range,
    cursor.date,
    weekStartsOn,
    calendar.workingDays,
  );
  // Working days, days off and a working day's hours (Settings › General ›
  // Region: working hours less the break) set the target.
  const workingDays =
    cursor.range === 'month'
      ? workingDaysInMonth(cursor.date, calendar)
      : countWorkingDays(
          cursor.range === 'week'
            ? weekDaysOn(cursor.date, weekStartsOn)
            : [cursor.date],
          calendar,
        );
  const target = workingDays * calendar.dayHours * 3600;

  const byEpic = new Map<string, SummaryRow & { seconds: number }>();
  for (const worklog of shown) {
    const key = worklog.epic?.key ?? '';
    const row = byEpic.get(key) ?? {
      key: key || 'none',
      name: worklog.epic ? worklog.epic.summary || worklog.epic.key : 'No epic',
      tone: worklog.epic ? epicTone(worklog.epic.key) : ('none' as const),
      time: '',
      seconds: 0,
    };
    row.seconds += worklog.seconds;
    byEpic.set(key, row);
  }
  const rows = [...byEpic.values()]
    .sort((a, b) => b.seconds - a.seconds)
    .map((row) => ({ ...row, time: formatDuration(row.seconds) }));
  const scale = Math.max(target, logged);

  // The drafts and timers' entries in view, and the total if they were
  // accepted: the selection's when something is selected (`acceptScope`).
  const span = rangeDaysOn(cursor.range, cursor.date, weekStartsOn);
  const inView = (
    useWorklogDrafts(span[0], addDays(span[span.length - 1], 1)).data ?? []
  ).filter((d) => dates.includes(isoDate(new Date(d.startedAt))));
  const [selection] = useTimesheetSelection();
  const heading = weekSummaryHeading(
    cursor.range,
    cursor.date,
    isoDate(new Date(now)),
    weekStartsOn,
  );
  const scope = acceptScope(inView, selection, heading);
  const accepting = new Set(scope.accept.ids);
  const drafts = inView.filter((d) => accepting.has(d.id));
  const drafted = drafts.reduce((sum, d) => sum + d.seconds, 0);
  const timed = drafts.filter((d) => d.timer).length;
  const proposed = drafts.length - timed;
  // `3 drafts, 2 timers selected`: what accepting takes.
  const scopeWords = `${[
    proposed > 0 ? `${proposed} ${proposed === 1 ? 'draft' : 'drafts'}` : '',
    timed > 0 ? `${timed} ${timed === 1 ? 'timer' : 'timers'}` : '',
  ]
    .filter(Boolean)
    .join(', ')}${scope.selected ? ' selected' : ''}`;
  const status = useWorklogDraftsStatus(
    span[0],
    addDays(span[span.length - 1], 1),
  ).data;
  const { shortcutFor } = usePlatform();

  return (
    <WeekSummaryPresenter
      heading={heading}
      logged={formatDuration(logged)}
      target={formatDuration(target)}
      segments={rows.map((row) => ({
        key: row.key,
        tone: row.tone,
        fraction: row.seconds / scale,
      }))}
      rows={rows}
      drafts={
        drafts.length > 0
          ? {
              text: `${scopeWords} · ${formatDuration(drafted)} → ${formatDuration(logged + drafted)} of ${formatDuration(target)} if accepted`,
              acceptLabel: scope.accept.label,
              discardLabel: scope.discard.label,
              ...(status?.stale ? { stale: status.stale } : {}),
              acceptShortcut: shortcutFor('timesheet.acceptAllDrafts'),
              discardShortcut: shortcutFor('timesheet.discardAllDrafts'),
              onAccept: () =>
                void runCommand('timesheet.acceptAllDrafts', undefined),
              onDiscard: () =>
                void runCommand('timesheet.discardAllDrafts', undefined),
              onRegenerate: () =>
                void runCommand(
                  'timesheet.generate',
                  generateParams(cursor.range, cursor.date, weekStartsOn),
                ),
            }
          : undefined
      }
    />
  );
}
