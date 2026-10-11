import {
  formatDuration,
  isoDate,
  parseIsoDate,
  startOfMonth,
  startOfWeekOn,
  visibleDaysOn,
  weeksInRangeOn,
  workingDaysInMonth,
} from '../../shared/calendar';
import { epicTone } from '../../shared/workflow';
import { useWorklogsForWeeks } from '../data/useWorklogs';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useWeekCursor } from '../hooks/useWeekCursor';
import {
  WeekSummaryPresenter,
  type SummaryRow,
} from '../presenters/WeekSummaryPresenter';

/** Daily target until it is configurable in settings. */
const DAY_HOURS = 8;

const monthName = new Intl.DateTimeFormat(undefined, { month: 'long' });
const fullDay = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** The side panel on the Week page: time logged in view, by epic. */
export function WeekSummaryContainer() {
  const [cursor] = useWeekCursor();
  const { weekStartsOn } = useCalendarPrefs();
  const worklogs =
    useWorklogsForWeeks(weeksInRangeOn(cursor.range, cursor.date, weekStartsOn))
      .data ?? [];
  const dates = visibleDaysOn(
    cursor.range,
    cursor.date,
    worklogs.map((w) => w.startedAt),
    weekStartsOn,
  );
  const shown = worklogs.filter((w) =>
    dates.includes(isoDate(new Date(w.startedAt))),
  );
  const logged = shown.reduce((sum, w) => sum + w.seconds, 0);
  const workingDays =
    cursor.range === 'day'
      ? 1
      : cursor.range === 'week'
        ? 5
        : workingDaysInMonth(cursor.date);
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

  const today = isoDate(new Date());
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
          : fullDay.format(parseIsoDate(cursor.date));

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
