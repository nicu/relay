import { useState } from 'react';
import {
  addDays,
  addMonths,
  formatDuration,
  isoDate,
  parseIsoDate,
  startOfWeek,
  visibleDays,
  weeksInRange,
  type CalendarRange,
} from '../../shared/calendar';
import type { Worklog } from '../../shared/data/models';
import { useWorklogsForWeeks } from '../data/useWorklogs';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePopover } from '../hooks/usePopover';
import { useStore } from '../hooks/useStore';
import { useWeekCursor } from '../hooks/useWeekCursor';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { WeekDisplayOptionsPresenter } from '../presenters/WeekDisplayOptionsPresenter';
import { WeekHeaderPresenter } from '../presenters/WeekHeaderPresenter';
import { MonthCalendarContainer } from './MonthCalendarContainer';
import {
  STACK_FROM_HOUR,
  WeekCalendarContainer,
  type CalendarDay,
} from './WeekCalendarContainer';

const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
/** `Mon 5`: weekday first, whatever the locale's usual order. */
const dayLabel = (date: Date) =>
  `${weekdayName.format(date)} ${date.getDate()}`;
const dayMonth = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});
const monthYear = new Intl.DateTimeFormat(undefined, {
  month: 'long',
  year: 'numeric',
});
const fullDay = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  day: 'numeric',
  month: 'short',
});

/** Opening many browser tabs at once is never what a stray Enter meant. */
const MAX_OPEN = 5;

const SHOW: Record<
  CalendarRange,
  'week.showDay' | 'week.showWeek' | 'week.showMonth'
> = {
  day: 'week.showDay',
  week: 'week.showWeek',
  month: 'week.showMonth',
};
const STEP_LABELS: Record<CalendarRange, [string, string]> = {
  day: ['Previous day', 'Next day'],
  week: ['Previous week', 'Next week'],
  month: ['Previous month', 'Next month'],
};

/** The user's worklogs on a calendar, by day, week or month. */
export function WeekPageContainer() {
  const [cursor, setCursor] = useWeekCursor();
  const week = startOfWeek(cursor.date);
  const worklogs = useWorklogsForWeeks(weeksInRange(cursor.range, cursor.date));
  const now = useNow();
  const today = isoDate(new Date(now));
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const display = useStore('week.display');
  const displayPopover = usePopover();
  useCommandHandler('week.toggleDisplayOptions', displayPopover.toggle);

  const move = (direction: 1 | -1) =>
    setCursor({
      date:
        cursor.range === 'month'
          ? addMonths(cursor.date, direction)
          : addDays(cursor.date, direction * (cursor.range === 'week' ? 7 : 1)),
    });
  useCommandHandler('week.previous', () => move(-1));
  useCommandHandler('week.next', () => move(1));
  useCommandHandler('week.today', () =>
    setCursor({ date: isoDate(new Date()) }),
  );
  useCommandHandler('week.showDay', (params) =>
    setCursor({ range: 'day', date: params?.date ?? cursor.date }),
  );
  useCommandHandler('week.showWeek', () => setCursor({ range: 'week' }));
  useCommandHandler('week.showMonth', () => setCursor({ range: 'month' }));

  const all = worklogs.data ?? [];
  const dates = visibleDays(
    cursor.range,
    cursor.date,
    all.map((w) => w.startedAt),
  );
  const days: CalendarDay[] = dates.map((date) => ({
    date,
    label: dayLabel(parseIsoDate(date)),
    today: date === today,
  }));
  const shown = all.filter((w) =>
    dates.includes(isoDate(new Date(w.startedAt))),
  );
  const logged = shown.reduce((sum, w) => sum + w.seconds, 0);

  // The command palette offers issue commands for the selected worklogs' issues.
  const picked = all.filter((w) => selection.has(w.id));
  usePaletteContext(
    picked.length === 0
      ? null
      : {
          kinds: ['issue'],
          count: picked.length,
          key: picked[0].issueKey,
          title: picked[0].issueSummary,
          issueKeys: [...new Set(picked.map((w) => w.issueKey))],
        },
  );

  const onActivate = (chosen: Worklog[]) => {
    const keys = [...new Set(chosen.map((w) => w.issueKey))];
    for (const key of keys.slice(0, MAX_OPEN)) {
      void runCommand('issue.openInBrowser', { key });
    }
  };

  const title =
    cursor.range === 'month'
      ? monthYear.format(parseIsoDate(cursor.date))
      : cursor.range === 'week'
        ? `Week of ${dayMonth.format(parseIsoDate(week))}`
        : fullDay.format(parseIsoDate(cursor.date));
  const openDay = (date: string) => void runCommand('week.showDay', { date });

  const body =
    worklogs.status === 'error' && !worklogs.data ? (
      <MessagePresenter
        title="Couldn’t load worklogs"
        detail={worklogs.error}
        tone="error"
      />
    ) : cursor.range === 'month' ? (
      <MonthCalendarContainer
        date={cursor.date}
        worklogs={all}
        today={today}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={onActivate}
        onOpenDay={openDay}
      />
    ) : (
      <WeekCalendarContainer
        days={days}
        worklogs={shown}
        now={now}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={onActivate}
        onOpenDay={cursor.range === 'week' ? openDay : undefined}
        stacked={display.stacked}
        rangeKey={`${cursor.range}:${cursor.range === 'week' ? week : cursor.date}:${display.stacked}`}
      />
    );

  return (
    <IssuesViewLayout
      header={
        <WeekHeaderPresenter
          title={title}
          logged={worklogs.status === 'loading' ? '…' : formatDuration(logged)}
          range={cursor.range}
          previousLabel={STEP_LABELS[cursor.range][0]}
          nextLabel={STEP_LABELS[cursor.range][1]}
          onRangeChange={(range) => void runCommand(SHOW[range], undefined)}
          onPrevious={() => void runCommand('week.previous', undefined)}
          onToday={() => void runCommand('week.today', undefined)}
          onNext={() => void runCommand('week.next', undefined)}
          // Stacking only applies to the time grid (day and week).
          showDisplay={cursor.range !== 'month'}
          displayOpen={displayPopover.open}
          displayButtonRef={displayPopover.buttonRef}
          onToggleDisplay={() =>
            void runCommand('week.toggleDisplayOptions', undefined)
          }
        />
      }
      headerPopover={
        displayPopover.open &&
        cursor.range !== 'month' && (
          <WeekDisplayOptionsPresenter
            popoverRef={displayPopover.popoverRef}
            stacked={display.stacked}
            stackFrom={`${String(STACK_FROM_HOUR).padStart(2, '0')}:00`}
            onStackedChange={(stacked) =>
              void runCommand('week.setDisplay', { change: { stacked } })
            }
          />
        )
      }
      body={body}
    />
  );
}
