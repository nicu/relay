import { useEffect, type KeyboardEvent } from 'react';
import { addDays, isoDate, parseIsoDate } from '../../shared/calendar';
import { formatDay } from '../../shared/format';
import { viewCommandForKeyPress } from '../../shared/keymap';
import { ACTIVITY_WEEKS, useActivityWeeks } from '../data/useActivity';
import { usePanelToggle } from '../hooks/usePanelToggle';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ActivityPageLayout } from '../layouts/ActivityPageLayout';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { ActivityLanesPresenter } from '../presenters/ActivityLanesPresenter';
import { ActivityWeeksPresenter } from '../presenters/ActivityWeeksPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { WeekHeaderPresenter } from '../presenters/WeekHeaderPresenter';
import { useActivityViews } from '../hooks/useActivityViews';
import { Loader, Notice } from '../primitives';
import {
  lanesBySlot,
  slotAxis,
  weekGrids,
} from '../view-models/activityHeatmap';

/** The Timesheet's stepping keys, which step the day here. */
const DAY_KEYS = [
  'timesheet.previous',
  'timesheet.next',
  'timesheet.today',
] as const;

/**
 * What the user did, from Jira and the linked repositories, as heatmaps
 * (docs/plans/activity.md): the weeks up to the shown day, per source, and
 * that day by half hour (the day's standup is its Standup view,
 * `StandupViewContainer`). Showing it
 * scans git and reads Jira in the background; what is stored shows
 * meanwhile.
 */
export function ActivityPageContainer() {
  const [cursor, setCursor] = useActivityCursor();
  const panelToggle = usePanelToggle();
  const { weekStartsOn, workingDays } = useCalendarPrefs();
  const { platform, keymap } = usePlatform();
  const today = isoDate(new Date(useNow()));
  const view = useActivityWeeks(cursor.day, today, weekStartsOn);
  const scan = useStore('activity.scan');

  // A visit refreshes what's gone stale.
  useEffect(() => {
    void runCommand('activity.refresh', { ifStale: true });
  }, []);

  // Days to come have nothing to show.
  const show = (day: string) =>
    setCursor({ day: day > today ? today : day, picked: null });
  useCommandHandler('timesheet.previous', () => show(addDays(cursor.day, -1)));
  useCommandHandler('timesheet.next', () => show(addDays(cursor.day, 1)));
  useCommandHandler('timesheet.today', () => show(today));

  const onKeyDown = (event: KeyboardEvent) => {
    const id = viewCommandForKeyPress(event, platform, DAY_KEYS, keymap);
    if (!id) return;
    event.preventDefault();
    void runCommand(id, undefined);
  };

  const shown = useLoaderVisible(view.status === 'loading', 'activity');
  const activity = view.data;

  let charts;
  if (view.status === 'error' && !activity) {
    charts = (
      <MessagePresenter
        title="Couldn’t load activity"
        detail={view.error}
        tone="error"
      />
    );
  } else if (!activity) {
    charts =
      shown === 'loader' ? (
        <Loader size="page" label="Loading activity…" />
      ) : null;
  } else {
    charts = (
      <>
        <ActivityWeeksPresenter
          title={`Last ${ACTIVITY_WEEKS} weeks`}
          detail="a square per day"
          sources={weekGrids(
            activity,
            view.weeks,
            cursor.day,
            today,
            workingDays,
          )}
          onPick={(week, day) => show(addDays(view.weeks[week], day))}
        />
        <ActivityLanesPresenter
          title={formatDay(parseIsoDate(cursor.day))}
          detail="a dot per half hour"
          lanes={lanesBySlot(activity, cursor.day, view.window, cursor.picked)}
          axis={slotAxis(view.window)}
          onPick={(lane, slot) =>
            setCursor({ ...cursor, picked: { lane, day: cursor.day, slot } })
          }
        />
      </>
    );
  }

  const notice =
    scan.errors.length > 0 ? (
      <Notice tone="warning" icon="warning">
        {scan.errors.map((e) => `${e.repo}: ${e.message}`).join(' · ')}
      </Notice>
    ) : activity && activity.lanes.length === 1 ? (
      <Notice>Link repositories in Settings to see your commits here.</Notice>
    ) : null;

  const views = useActivityViews('activity');
  const header = (
    <WeekHeaderPresenter
      panelToggle={panelToggle}
      views={views}
      title={formatDay(parseIsoDate(cursor.day))}
      previousLabel="Previous day"
      nextLabel="Next day"
      onPrevious={() => void runCommand('timesheet.previous', undefined)}
      onToday={() => void runCommand('timesheet.today', undefined)}
      onNext={() => void runCommand('timesheet.next', undefined)}
      // Where to link one: the header's, not a button in the notice.
      tools={
        activity && activity.lanes.length === 1
          ? [
              {
                id: 'link-repositories',
                icon: 'repo',
                label: 'Link repositories…',
                onClick: () =>
                  void runCommand('settings.open', {
                    section: 'repositories',
                    row: 'repositories.repos',
                  }),
              },
            ]
          : []
      }
    />
  );
  return (
    <ListPageLayout
      header={header}
      body={
        <ActivityPageLayout
          notice={notice}
          charts={charts}
          onKeyDown={onKeyDown}
        />
      }
    />
  );
}
