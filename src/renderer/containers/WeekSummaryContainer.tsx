import {
  countWorkingDays,
  formatDuration,
  isoDate,
  parseIsoDate,
  startOfMonth,
  startOfWeekOn,
  weekDaysOn,
  workingDaysInMonth,
} from '../../shared/calendar';
import { formatDay } from '../../shared/format';
import { epicTone } from '../../shared/workflow';
import { useWorklogsInView } from '../data/useWorklogs';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useNow } from '../hooks/useNow';
import { useWeekCursor } from '../hooks/useWeekCursor';
import {
  WeekSummaryPresenter,
  type SummaryRow,
} from '../presenters/WeekSummaryPresenter';

/** Daily target until it is configurable in settings. */
const DAY_HOURS = 8;

const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });

/** The side panel on the Timesheet: time logged in view, by epic. */
export function WeekSummaryContainer() {
  const [cursor] = useWeekCursor();
  const now = useNow();
  const calendar = useCalendarPrefs();
  const { weekStartsOn } = calendar;
  const { shown, logged } = useWorklogsInView(
    cursor.range,
    cursor.date,
    weekStartsOn,
    calendar.workingDays,
  );
  // Working days and days off (Settings › General › Region) set the target.
  const workingDays =
    cursor.range === 'month'
      ? workingDaysInMonth(cursor.date, calendar)
      : countWorkingDays(
          cursor.range === 'week'
            ? weekDaysOn(cursor.date, weekStartsOn)
            : [cursor.date],
          calendar,
        );
  const target = workingDays * DAY_HOURS * 3600;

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

  const today = isoDate(new Date(now));
  const heading =
    cursor.range === 'month'
      ? startOfMonth(today) === startOfMonth(cursor.date)
        ? 'This month'
        : monthName.format(parseIsoDate(cursor.date))
      : cursor.range === 'week'
        ? startOfWeekOn(today, weekStartsOn) ===
          startOfWeekOn(cursor.date, weekStartsOn)
          ? 'This week'
          : 'Week'
        : cursor.date === today
          ? 'Today'
          : formatDay(parseIsoDate(cursor.date));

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
    />
  );
}
