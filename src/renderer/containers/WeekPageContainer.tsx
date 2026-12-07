import { addDays, isoDate, rangeDaysOn } from '../../shared/calendar';
import { gridKey, weekTitle } from '../../shared/week-view';
import { useWorklogsInView } from '../data/useWorklogs';
import { useLiveWorklogDrafts } from '../hooks/useLiveWorklogDrafts';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { usePluginSlot } from '../hooks/usePluginSlot';
import { useWeekCursor } from '../hooks/useWeekCursor';
import { useWeekDisplayMenu } from '../hooks/useWeekDisplayMenu';
import { useWeekDrafts } from '../hooks/useWeekDrafts';
import { useWeekEntries } from '../hooks/useWeekEntries';
import { useWeekNavigation } from '../hooks/useWeekNavigation';
import { usePanelToggle } from '../hooks/usePanelToggle';
import { useWeekSelection } from '../hooks/useWeekSelection';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Loader } from '../primitives';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { WeekHeaderPresenter } from '../presenters/WeekHeaderPresenter';
import { calendarDays } from '../view-models/timesheetCalendar';
import { acceptTool } from '../view-models/timesheetDraft';
import { PLUGIN_MENU_PRIORITY } from '../view-models/plugins';
import { WorklogMonthContainer } from './WorklogMonthContainer';
import { WeekCalendarContainer } from './WeekCalendarContainer';

/**
 * The user's worklogs on a calendar, by day, week or month; the month's
 * time is the right side (`WeekPanelContainer`), and Space peeks at the
 * selected worklog's or draft's issue.
 */
export function WeekPageContainer() {
  const [cursor] = useWeekCursor();
  const { range, date } = cursor;
  const { weekStartsOn, workingDays } = useCalendarPrefs();
  const worklogs = useWorklogsInView(range, date, weekStartsOn, workingDays);
  const { all, dates, shown } = worklogs;
  // Timesheet drafts on the days the range's grid spans.
  const span = rangeDaysOn(range, date, weekStartsOn);
  const drafts =
    useLiveWorklogDrafts(span[0], addDays(span[span.length - 1], 1)).data ?? [];
  const now = useNow();
  const today = isoDate(new Date(now));
  const title = weekTitle(range, date, weekStartsOn);

  const [selection, setSelection] = useWeekSelection(all, drafts);
  const displayMenu = useWeekDisplayMenu(range);
  const { display } = displayMenu;
  const stepper = useWeekNavigation();
  const draftsMenu = useWeekDrafts({
    drafts,
    dates,
    selection,
    title,
    weekStartsOn,
  });
  const { onEntryMenu, onActivate } = useWeekEntries(drafts, selection);
  const accept = acceptTool(draftsMenu.scope);
  const { shortcutFor } = usePlatform();
  const panelToggle = usePanelToggle();
  const plugins = usePluginSlot('timesheet.header', {
    range,
    date,
    days: dates,
  });

  // The first read of the range: the loader, never an empty grid.
  const phase = useLoaderVisible(
    worklogs.status === 'loading' && !worklogs.data,
  );
  const calendar =
    range === 'month' ? (
      <WorklogMonthContainer
        date={date}
        proportional={display.proportional}
        worklogs={all}
        drafts={drafts}
        onEntryMenu={onEntryMenu}
        today={today}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={onActivate}
        onOpenDay={(day) => void runCommand('timesheet.showDay', { date: day })}
      />
    ) : (
      <WeekCalendarContainer
        days={calendarDays(dates, today)}
        worklogs={shown}
        drafts={drafts}
        onEntryMenu={onEntryMenu}
        now={now}
        selection={selection}
        onSelectionChange={setSelection}
        onActivate={onActivate}
        stacked={display.stacked}
        rangeKey={gridKey(range, date, weekStartsOn, display.stacked)}
      />
    );
  const failed = worklogs.status === 'error' && !worklogs.data;
  const body =
    phase !== 'content' ? (
      phase === 'loader' && <Loader size="page" label="Loading worklogs…" />
    ) : failed ? (
      <MessagePresenter
        title="Couldn’t load worklogs"
        detail={worklogs.error}
        tone="error"
      />
    ) : (
      calendar
    );

  return (
    <ListPageLayout
      header={
        <WeekHeaderPresenter
          title={title}
          range={range}
          {...stepper}
          showDisplay
          panelToggle={panelToggle}
          displayOpen={displayMenu.open}
          displayButtonRef={displayMenu.buttonRef}
          onToggleDisplay={() =>
            void runCommand('view.displayOptions', undefined)
          }
          onToggleDrafts={() =>
            void runCommand('timesheet.draftsMenu', undefined)
          }
          draftsOpen={draftsMenu.open}
          draftsButtonRef={draftsMenu.buttonRef}
          pluginActions={plugins.actions}
          pluginMenuPriority={PLUGIN_MENU_PRIORITY}
          onPluginAction={plugins.run}
          // Accept N while there's anything to accept (acceptTool);
          // creating drafts is the Drafts menu's.
          tools={
            accept
              ? [
                  {
                    id: accept.id,
                    icon: accept.icon,
                    label: accept.label,
                    title: accept.title,
                    shortcut: shortcutFor(accept.command),
                    onClick: () =>
                      void runCommand('timesheet.acceptAllDrafts', undefined),
                  },
                ]
              : []
          }
        />
      }
      body={body}
    />
  );
}
