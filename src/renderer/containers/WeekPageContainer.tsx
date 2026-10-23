import { useEffect } from 'react';
import {
  addDays,
  addMonths,
  isoDate,
  parseIsoDate,
  rangeDaysOn,
  startOfWeekOn,
  type CalendarRange,
} from '../../shared/calendar';
import {
  isWorklogDraft,
  type Worklog,
  type WorklogDraft,
} from '../../shared/data/models';
import { formatClockTime, formatDay } from '../../shared/format';
import { useMutation } from '../data/useMutation';
import { useWorklogDrafts, useWorklogsInView } from '../data/useWorklogs';
import { openIssues } from '../hooks/openIssues';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { useSelectedDraft } from '../hooks/useSelectedDraft';
import { useTimesheetSelection } from '../hooks/useTimesheetSelection';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { generateParams } from '../../shared/timesheet';
import { useContextMenu, useMenuButton } from '../hooks/useContextMenu';
import { useDraftMenus } from '../hooks/useDraftMenus';
import { useStore } from '../hooks/useStore';
import { useWeekCursor } from '../hooks/useWeekCursor';
import { useIssueCursor, WEEK_CURSOR_VIEW } from '../hooks/useIssueCursor';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { WeekHeaderPresenter } from '../presenters/WeekHeaderPresenter';
import { MonthCalendarContainer } from './MonthCalendarContainer';
import {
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
  const { weekStartsOn, timeFormat, workStart, workingDays } =
    useCalendarPrefs();
  const week = startOfWeekOn(cursor.date, weekStartsOn);
  const worklogs = useWorklogsInView(
    cursor.range,
    cursor.date,
    weekStartsOn,
    workingDays,
  );
  const { all, dates, shown } = worklogs;
  // Timesheet drafts on the days the range's grid spans.
  const span = rangeDaysOn(cursor.range, cursor.date, weekStartsOn);
  const drafts =
    useWorklogDrafts(span[0], addDays(span[span.length - 1], 1)).data ?? [];
  const now = useNow();
  const today = isoDate(new Date(now));
  const [selection, setSelectionState] = useTimesheetSelection();
  // One worklog selected: its issue shows in the right panel, as on an
  // epic's page; none or several: the week's summary.
  const [, setIssueCursor] = useIssueCursor();
  // Exactly one draft selected: the side panel shows it, kept current.
  const [, setSelectedDraft] = useSelectedDraft();
  const selectedDraft =
    selection.size === 1 ? drafts.find((d) => selection.has(d.id)) : undefined;
  useEffect(() => {
    setSelectedDraft(selectedDraft ?? null);
  }, [selectedDraft, setSelectedDraft]);
  useEffect(() => () => setSelectedDraft(null), [setSelectedDraft]);
  const setSelection = (next: ReadonlySet<string>) => {
    setSelectionState(next);
    const only =
      next.size === 1
        ? [...all, ...drafts].find((w) => next.has(w.id))
        : undefined;
    setIssueCursor({ view: WEEK_CURSOR_VIEW, key: only?.issueKey ?? null });
  };
  const display = useStore('week.display');
  const displayMenu = useMenuButton();
  // Drafts: for the month, or the days the day or week grid spans.
  const draftsMenu = useMenuButton();
  const { rangeEntries, draftEntries } = useDraftMenus();
  const openMenu = useContextMenu();
  // A draft's menu: it, then every draft on its day.
  const onDraftMenu = (
    draft: WorklogDraft,
    at: { x: number; y: number } | Element,
  ) => {
    const day = isoDate(new Date(draft.startedAt));
    void openMenu(
      draftEntries(
        draft,
        drafts.filter((d) => isoDate(new Date(d.startedAt)) === day),
      ),
      at,
    );
  };
  useCommandHandler('week.toggleDisplayOptions', () => {
    // The month sizes its entries; the time grid (day and week) stacks them.
    if (cursor.range === 'month') {
      void displayMenu.show([
        {
          label: 'Size Entries by Time',
          checked: display.proportional,
          run: () =>
            void runCommand('week.setDisplay', {
              change: { proportional: !display.proportional },
            }),
        },
      ]);
      return;
    }
    const from = formatClockTime(workStart, timeFormat);
    void displayMenu.show([
      {
        label: `Stack Worklogs from ${from}`,
        checked: display.stacked,
        run: () =>
          void runCommand('week.setDisplay', {
            change: { stacked: !display.stacked },
          }),
      },
    ]);
  });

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

  const days: CalendarDay[] = dates.map((date) => ({
    date,
    label: dayLabel(parseIsoDate(date)),
    today: date === today,
  }));

  // The command palette offers issue commands for the selected worklogs' issues.
  const picked = all.filter((w) => selection.has(w.id));
  usePaletteContext(
    picked.length === 0
      ? null
      : {
          kinds: ['issue'],
          count: picked.length,
          key: picked[0].issueKey,
          type: picked[0].issueType,
          title: picked[0].issueSummary,
          issueKeys: [...new Set(picked.map((w) => w.issueKey))],
        },
  );

  // One worklog or draft opens to edit (double-click, Enter); several,
  // their issues.
  const onActivate = (chosen: (Worklog | WorklogDraft)[]) => {
    const [first] = chosen;
    if (chosen.length === 1 && isWorklogDraft(first))
      void runCommand('timesheet.editDraft', { draft: first });
    else if (chosen.length === 1)
      void runCommand('worklog.edit', { worklog: first });
    else
      openIssues(
        [...new Set(chosen.flatMap((w) => (w.issueKey ? [w.issueKey] : [])))],
        'browser',
      );
  };

  // Drafts: the selected ones (A, ⌫), or all the range shows (⇧A, ⇧⌫).
  const accept = useMutation('worklogDraftsAccept');
  const discard = useMutation('worklogDraftsDiscard');
  const pickedDrafts = drafts.filter((d) => selection.has(d.id));
  const shownDrafts = drafts.filter((d) =>
    dates.includes(isoDate(new Date(d.startedAt))),
  );
  useCommandHandler('timesheet.draftsMenu', () => {
    const generate = () =>
      void runCommand(
        'timesheet.generate',
        generateParams(cursor.range, cursor.date, weekStartsOn),
      );
    void draftsMenu.show(
      rangeEntries(
        `Generate Drafts for ${title}`,
        generate,
        shownDrafts.length,
      ),
    );
  });
  // A failure says so, in the toast.
  const report = async (verb: string, done: Promise<string | undefined>) => {
    const error = await done;
    if (error)
      void runCommand('app.toast', {
        message: `Couldn’t ${verb} drafts: ${error.replace(/^Error invoking remote method '[^']+': (Error: )?/, '')}`,
      });
  };
  const draftIds = (params?: { ids: string[] }) =>
    params?.ids ?? pickedDrafts.map((d) => d.id);
  useCommandHandler(
    'timesheet.acceptDrafts',
    (params) => void report('accept', accept.run({ ids: draftIds(params) })),
    pickedDrafts.length > 0,
  );
  useCommandHandler(
    'timesheet.discardDrafts',
    (params) => void report('discard', discard.run({ ids: draftIds(params) })),
    pickedDrafts.length > 0,
  );
  useCommandHandler(
    'timesheet.acceptAllDrafts',
    () =>
      void report('accept', accept.run({ ids: shownDrafts.map((d) => d.id) })),
    shownDrafts.length > 0,
  );
  useCommandHandler(
    'timesheet.discardAllDrafts',
    () =>
      void report(
        'discard',
        discard.run({ ids: shownDrafts.map((d) => d.id) }),
      ),
    shownDrafts.length > 0,
  );

  const title =
    cursor.range === 'month'
      ? monthYear.format(parseIsoDate(cursor.date))
      : cursor.range === 'week'
        ? `Week of ${dayMonth.format(parseIsoDate(week))}`
        : formatDay(parseIsoDate(cursor.date));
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
        proportional={display.proportional}
        worklogs={all}
        drafts={drafts}
        onDraftMenu={onDraftMenu}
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
        drafts={drafts}
        onDraftMenu={onDraftMenu}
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
          range={cursor.range}
          previousLabel={STEP_LABELS[cursor.range][0]}
          nextLabel={STEP_LABELS[cursor.range][1]}
          onRangeChange={(range) => void runCommand(SHOW[range], undefined)}
          onPrevious={() => void runCommand('week.previous', undefined)}
          onToday={() => void runCommand('week.today', undefined)}
          onNext={() => void runCommand('week.next', undefined)}
          showDisplay
          displayOpen={displayMenu.open}
          displayButtonRef={displayMenu.buttonRef}
          onToggleDisplay={() =>
            void runCommand('week.toggleDisplayOptions', undefined)
          }
          onToggleDrafts={() =>
            void runCommand('timesheet.draftsMenu', undefined)
          }
          draftsOpen={draftsMenu.open}
          draftsButtonRef={draftsMenu.buttonRef}
        />
      }
      body={body}
    />
  );
}
