import { useEffect, type KeyboardEvent } from 'react';
import { addDays, isoDate, parseIsoDate } from '../../shared/calendar';
import { formatDay } from '../../shared/format';
import { viewCommandForKeyPress } from '../../shared/keymap';
import { ACTIVITY_WEEKS, useActivityWeeks } from '../data/useActivity';
import { usePanelToggle } from '../hooks/usePanelToggle';
import { useActivityCursor } from '../hooks/useActivityCursor';
import { StandupViewContainer } from './StandupViewContainer';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { ActivityPageLayout } from '../layouts/ActivityPageLayout';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { ActivityLanesPresenter } from '../presenters/ActivityLanesPresenter';
import { ActivityWeeksPresenter } from '../presenters/ActivityWeeksPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { WeekHeaderPresenter } from '../presenters/WeekHeaderPresenter';
import {
  GhostButton,
  Loader,
  Notice,
  type SegmentedOption,
} from '../primitives';
import type { ActivityView } from '../../shared/activity';
import {
  lanesBySlot,
  slotAxis,
  weekGrids,
} from '../view-models/activityHeatmap';

/** The Timesheet's stepping keys, which step the day here. */
const DAY_KEYS = ['week.previous', 'week.next', 'week.today'] as const;

/** The header's views. */
const VIEWS: SegmentedOption<ActivityView>[] = [
  { value: 'activity', label: 'Activity' },
  { value: 'standup', label: 'Standup' },
];

/**
 * What the user did, from Jira and the linked repositories, as heatmaps
 * (docs/plans/activity.md): the weeks up to the shown day, per source, and
 * that day by half hour. Or, on its Standup view, the day's standup notes
 * (docs/plans/standup.md), a picked issue in the side panel. Showing it
 * scans git and reads Jira in the background; what is stored shows
 * meanwhile.
 */
export function ActivityPageContainer({
  view: shownView,
}: {
  /** Its view, from the page shown (`activity` or `standup`). */
  view: ActivityView;
}) {
  const [cursor, setCursor] = useActivityCursor();
  const panelToggle = usePanelToggle();
  const { weekStartsOn, workingDays } = useCalendarPrefs();
  const { platform, keymap } = usePlatform();
  const today = isoDate(new Date(useNow()));
  const view = useActivityWeeks(cursor.day, today, weekStartsOn);
  const scan = useStore('activity.scan');

  // A visit refreshes what's older than a couple of minutes.
  useEffect(() => {
    void runCommand('activity.refresh', undefined);
  }, []);

  // Days to come have nothing to show.
  const show = (day: string) =>
    setCursor({ day: day > today ? today : day, picked: null });
  useCommandHandler('week.previous', () => show(addDays(cursor.day, -1)));
  useCommandHandler('week.next', () => show(addDays(cursor.day, 1)));
  useCommandHandler('week.today', () => show(today));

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
        <Loader size="page" label="Loading activity" />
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
      <Notice
        actions={
          <GhostButton
            label="Link Repositories…"
            onClick={() =>
              void runCommand('settings.open', {
                section: 'repositories',
                row: 'repositories.repos',
              })
            }
          />
        }
      >
        Link repositories in Settings to see your commits here.
      </Notice>
    ) : null;

  const header = (
    <WeekHeaderPresenter
      panelToggle={panelToggle}
      title={formatDay(parseIsoDate(cursor.day))}
      previousLabel="Previous day"
      nextLabel="Next day"
      onPrevious={() => void runCommand('week.previous', undefined)}
      onToday={() => void runCommand('week.today', undefined)}
      onNext={() => void runCommand('week.next', undefined)}
      views={{
        options: VIEWS,
        value: shownView,
        onChange: (next) =>
          void runCommand('activity.setView', {
            view: next as ActivityView,
          }),
      }}
    />
  );
  // The standup: the day's issues as My work draws them, under this header.
  if (shownView === 'standup')
    return <StandupViewContainer date={cursor.day} header={header} />;
  return (
    <IssuesViewLayout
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
