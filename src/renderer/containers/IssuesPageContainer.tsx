import type { Issue } from '../../shared/data/models';
import type { IssueListView } from '../../shared/data/queries';
import { CALENDAR_LAYOUT_SHOWN } from '../../shared/issue-calendar';
import { useIssueList } from '../data/useIssueList';
import { runCommand } from '../hooks/useCommands';
import { useGroupFolds } from '../hooks/useGroupFolds';
import { useIssueViewCalendar } from '../hooks/useIssueViewCalendar';
import { useIssueViewGroups } from '../hooks/useIssueViewGroups';
import { useIssueViewKeys } from '../hooks/useIssueViewKeys';
import { useIssueViewMode } from '../hooks/useIssueViewMode';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useNow } from '../hooks/useNow';
import { usePanelToggle } from '../hooks/usePanelToggle';
import { commandTestId } from '../primitives/testId';
import { usePlatform } from '../hooks/usePlatform';
import { useSyncMenu } from '../hooks/useSyncMenu';
import { EpicPageLayout } from '../layouts/EpicPageLayout';
import { ListPageLayout } from '../layouts/ListPageLayout';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import {
  type IssueViewControls,
  issuesViewBody,
  type IssuesViewProps,
  viewModeOptions,
} from '../view-models/issuesView';
import { VIEW_MODE_COMMANDS } from '../view-models/epicPage';
import { useToolbar } from '../hooks/useToolbar';
import { IssueFilterBarContainer } from './IssueFilterBarContainer';
import { IssuesViewBodyContainer } from './IssuesViewBodyContainer';

/** An issue list (My work, Triage, a project), as a grouped list or a board. */
export function IssuesPageContainer({
  list,
  ...props
}: Omit<IssuesViewProps, 'read'> & {
  /** The issues it shows. */
  list: IssueListView;
}) {
  return <IssuesViewContainer {...props} read={useIssueList(list)} />;
}

const NO_ISSUES: readonly Issue[] = [];

/**
 * A view of issues (any read of them: a stored list, Standup's, an epic's),
 * as a grouped list, a board, a Timeline or a calendar, under the view's
 * header or a page's head (`head`: a project's, a release's or an epic's).
 * The pipeline is `useIssueViewGroups`, the body `issuesViewBody`'s choice.
 */
export function IssuesViewContainer(props: IssuesViewProps) {
  const { read, head, timeline, storageKey } = props;
  const calendarLayout = props.calendarLayout ?? CALENDAR_LAYOUT_SHOWN;
  const { shortcutFor } = usePlatform();
  const panelToggle = usePanelToggle();
  const now = useNow();
  const mode = useIssueViewMode(storageKey, props.defaultMode ?? 'list', {
    timeline: !!timeline,
    calendar: calendarLayout,
  });
  const sync = useSyncMenu(props.status);
  const pipe = useIssueViewGroups({ ...props, mode, now, extra: sync.entries });
  const { view, filters, people, releaseCalendar, groups, issues } = pipe;
  const { display } = view;
  const keys = useIssueViewKeys({ ...props, issues });
  const folds = useGroupFolds(storageKey, groups, !!props.foldedByDefault);
  // The Releases page's calendar draws its releases only.
  const calendarIssues = releaseCalendar ? NO_ISSUES : pipe.shown;
  const calendar = useIssueViewCalendar({
    place: storageKey,
    enabled: mode === 'calendar',
    releasesOnly: !!releaseCalendar,
    display,
    setDisplay: view.setDisplay,
    issues: calendarIssues,
    groups,
    now,
    dayReleases: releaseCalendar?.days,
  });

  const shownCount = pipe.draftIssues.length + pipe.rest.length;
  const phase = useLoaderVisible(read.status === 'loading');
  const body = issuesViewBody({
    phase,
    read,
    mode,
    timeline: !!timeline,
    releaseCalendar: !!releaseCalendar,
    total: issues.length,
    shown: shownCount,
    empty: props.empty,
    calendar: {
      grid: calendar.grid,
      dayEmpty: calendar.dayEmpty,
      title: calendar.controls.title,
      undated: calendar.undated ? calendar.undatedMessage : null,
    },
  });
  const bodyView = (
    <IssuesViewBodyContainer
      body={body}
      loading={props.loading}
      keys={keys}
      groups={groups}
      collapsed={folds.collapsed}
      onCollapsedChange={folds.setCollapsed}
      flat={display.grouping === 'none'}
      columns={pipe.columns}
      calendar={calendar}
      issues={calendarIssues}
      now={now}
      dayNotes={props.dayNotes}
      underHead={!!head}
      // Its own rows (a project's epics) or the list's, narrowed by the
      // same filters.
      timeline={(list) =>
        timeline?.(
          list,
          {
            filters: filters.filters,
            context: pipe.filterContext,
            people: { chosen: people.chosen, me: people.me },
            lineStatus: props.burnupLine ? display.burnupStatus : null,
          },
          { groups, issues: pipe.shown },
        )
      }
    />
  );

  // View, the calendar's period and the layout switch: in the header, or,
  // under a head, in the filter bar; those the user hides in its ⋯.
  const listToolbar = useToolbar('issues');
  const viewControls: IssueViewControls = {
    ...listToolbar,
    // The page's tools: each a command by id, its shortcut beside it.
    tools: props.tools?.map((tool) => ({
      // `button-releases-move-to-next-selected`: the action, wherever drawn.
      id: commandTestId('button', tool.command),
      icon: tool.icon,
      label: tool.label,
      shortcut: shortcutFor(tool.command),
      onClick: tool.run,
    })),
    display: {
      open: view.menuOpen,
      buttonRef: view.menuButtonRef,
      onToggle: view.toggleMenu,
    },
    calendar: mode === 'calendar' ? calendar.controls : undefined,
    layout: {
      mode,
      options: viewModeOptions({
        timeline: !!timeline,
        calendar: calendarLayout,
      }),
      onChange: (next) => void runCommand(VIEW_MODE_COMMANDS[next], undefined),
    },
  };
  const projects = pipe.projects ?? [];
  const releaseBar = releaseCalendar?.bar(
    calendar.range,
    calendar.date,
    projects,
  );
  const barFilters = releaseCalendar?.filters ?? filters;
  const toolbar = (issues.length > 0 ||
    !!head ||
    !!props.day ||
    !!releaseBar) && (
    <IssueFilterBarContainer
      without={props.without}
      pinned={releaseBar ? undefined : props.pinnedFilters}
      issues={pipe.yours}
      filters={barFilters.filters}
      onToggle={barFilters.toggle}
      onClearField={(field) => barFilters.set(field, [])}
      onClearAll={barFilters.clear}
      subject={releaseBar?.subject}
      people={
        props.withPeople && !releaseBar
          ? {
              people: pipe.everyone,
              chosen: people.chosen,
              onToggle: people.toggle,
              onClear: people.clear,
            }
          : undefined
      }
      total={releaseBar?.total ?? issues.length}
      shown={releaseBar?.shown ?? shownCount}
      controls={head ? viewControls : undefined}
    />
  );

  const controls: IssueViewControls = {
    ...listToolbar,
    onNewIssue: () => void runCommand('issues.create', props.newIssue),
    newIssueShortcut: shortcutFor('issues.create'),
    ...(head ? {} : viewControls),
  };
  const header = props.header?.(controls) ?? (
    <IssuesViewHeaderPresenter
      title={props.title}
      panelToggle={panelToggle}
      // A calendar steps as the Timesheet does: Today ‹ ›, its period, and
      // Day | Week | Month.
      day={
        props.day ??
        (mode === 'calendar'
          ? {
              label: calendar.controls.title,
              stepper: calendar.stepper,
              range: {
                value: calendar.range,
                options: calendar.ranges,
                onChange: calendar.stepper.onRangeChange,
              },
            }
          : undefined)
      }
      views={props.views}
      // A calendar of releases counts them in its bar.
      count={read.data && !releaseCalendar ? issues.length : undefined}
      controls={controls}
      status={sync.status}
    />
  );

  if (head) {
    const fill = body.kind === 'board' || body.kind === 'calendar';
    return (
      <EpicPageLayout
        header={header}
        head={head.head}
        labels={head.labels}
        progress={head.progress}
        toolbar={toolbar}
        body={bodyView}
        fit={fill ? 'fill' : 'flow'}
        onBodyMouseDown={keys.onRegionMouseDown}
      />
    );
  }
  return (
    <ListPageLayout
      toolbar={toolbar}
      header={header}
      notice={props.notice}
      body={bodyView}
    />
  );
}
