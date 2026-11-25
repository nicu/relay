import {
  countWorkingDays,
  weekDaysOn,
  workingDaysInMonth,
} from '../../shared/calendar';
import { epicTone } from '../../shared/workflow';
import { generateParams } from '../../shared/timesheet';
import { useWorklogDraftsStatus, useWorklogsInView } from '../data/useWorklogs';
import { runCommand } from '../hooks/useCommands';
import { useTimesheetDrafts } from '../hooks/useTimesheetDrafts';
import {
  WeekSummaryPresenter,
  type SummaryRow,
} from '../presenters/WeekSummaryPresenter';
import { formatDuration, plural } from '../../shared/format';

/** The Timesheet's strip under its header: time logged in view, by epic. */
export function WeekSummaryContainer() {
  const { cursor, calendar, heading, logged, from, to, scope, drafts } =
    useTimesheetDrafts();
  const { weekStartsOn } = calendar;
  const { shown } = useWorklogsInView(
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

  // What Accept takes (the Drafts menu's), and the total if it were accepted.
  const drafted = drafts.reduce((sum, d) => sum + d.seconds, 0);
  const timed = drafts.filter((d) => d.timer).length;
  const proposed = drafts.length - timed;
  // `3 drafts, 2 timers selected`: what accepting takes.
  const scopeWords = `${[
    proposed > 0 ? `${plural(proposed, 'draft')}` : '',
    timed > 0 ? `${plural(timed, 'timer')}` : '',
  ]
    .filter(Boolean)
    .join(', ')}${scope.selected ? ' selected' : ''}`;
  const status = useWorklogDraftsStatus(from, to).data;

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
              ...(status?.stale ? { stale: status.stale } : {}),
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
