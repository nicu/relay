import { usePanelToggle } from '../hooks/usePanelToggle';
import { usePlatform } from '../hooks/usePlatform';
import {
  filterIssues,
  type FilterContext,
  type IssueFilters,
} from '../../shared/issue-filters';
import { useReleaseCalendar } from '../hooks/useReleaseCalendar';
import { useIssueFilters } from '../hooks/useIssueFilters';
import { usePeopleFilter } from '../hooks/usePeopleFilter';
import { epicPeople } from '../../shared/epic-people';
import { IssueFilterBarContainer } from './IssueFilterBarContainer';
import {
  useMemo,
  useState,
  type ComponentProps,
  type KeyboardEvent,
  type ReactNode,
} from 'react';
import {
  COMMANDS,
  type CommandId,
  type CommandParams,
} from '../../shared/commands';
import { viewCommandForKeyPress } from '../../shared/keymap';
import type { MenuEntry } from '../hooks/useContextMenu';
import {
  groupIssues,
  statusColumns,
  type IssueGroup,
} from '../../shared/workflow';
import {
  SHARED_GROUPINGS,
  type IssueGrouping,
} from '../../shared/issue-display';
import type { ReadResult } from '../data/useDataQuery';
import type { Issue } from '../../shared/data/models';
import type { IssueListView } from '../../shared/data/queries';
import { useIssueList } from '../data/useIssueList';
import { useFilterContext } from '../data/useFilterContext';
import { useReleaseSchedule } from '../hooks/useReleaseSchedule';
import { withReleaseDates, type ReleaseLane } from '../../shared/release-lanes';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueDisplay } from '../hooks/useIssueDisplay';
import { useIssueListKeys } from '../hooks/useIssueListKeys';
import { useIssueSelection } from '../hooks/useIssueSelection';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { openIssues } from '../hooks/openIssues';
import { useStore } from '../hooks/useStore';
import { useIssueCalendar } from '../hooks/useIssueCalendar';
import { CALENDAR_LAYOUT_SHOWN } from '../../shared/issue-calendar';
import { IssueCalendarContainer } from './IssueCalendarContainer';
import { isoDate } from '../../shared/calendar';
import { EpicPageLayout } from '../layouts/EpicPageLayout';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import type { HeaderViews } from '../presenters/WeekHeaderPresenter';
import type { CalendarStepperProps } from '../presenters/CalendarStepperPresenter';
import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import type { IssueViewControls } from '../presenters/IssueViewControlsPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueListContainer } from './IssueListContainer';
import { VIEW_MODE_COMMANDS } from '../view-models/epicPage';
import { fetchProgress } from '../view-models/fetchEverything';
import {
  draftsGroup,
  releaseGroupOpen,
  toViewItem,
  type IssueRowTag,
  type IssueViewGroup,
} from '../view-models/issueRow';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { Loader } from '../primitives';

interface IssuesPageContainerProps {
  /** Which view this is (`my-work`, `triage`); display options are per view. */
  viewId: string;
  title: string;
  /** The issues it shows. */
  list: IssueListView;
  /** Drafts first, in their own group (My work). */
  withDrafts?: boolean;
  /**
   * Which of the list's issues show: the rest left it locally, before the
   * list's next read (Triage: assigned, or put in an epic).
   */
  keep?: (issue: Issue) => boolean;
  /**
   * Grouped by project while the view has no options of its own, when its
   * issues are in more than one (Triage).
   */
  byProject?: boolean;
  /** Its issues are anyone's: the filter bar's Assignee, F and ⌥M (a project's page). */
  withPeople?: boolean;
  /** Where its list / board choice and folded groups are kept. */
  storageKey: string;
  loading: string;
  /** Shown when the list is empty. */
  empty: { title: string; detail: string };
  /**
   * A head over the issues, as an epic's page has (a project's page): its
   * title and progress scroll away, the filter bar sticks.
   */
  head?: { head: ReactNode; progress?: ReactNode };
  /**
   * Its Timeline, drawn from the list's props and what the filter bar lets
   * through: its own rows (a project's Roadmap), or the list's (My work's
   * and Standup's). The layout switch offers it, as an epic's page
   * does.
   */
  timeline?: (
    list: TimelineListProps,
    shown: TimelineFilters,
    rows: TimelineRows,
  ) => ReactNode;
  /**
   * Issues pinned over the list's groups in groups of their own (a
   * project's Unclaimed and Gone quiet): those `holds` takes, as of `now`,
   * leave their groups; on the board they stay in their columns.
   */
  pinned?: {
    holds: (issue: Issue, now: number) => boolean;
    group: (issues: Issue[], now: number) => IssueViewGroup[];
  };
  /** The view it opens in until one is chosen (`list`). */
  defaultMode?: IssuesViewMode;
  /** The grouping it shows until one is chosen (the Releases page's Release). */
  defaultGrouping?: IssueGrouping;
  /**
   * The Releases page's releases (`releaseLanes`): its Release grouping is
   * a group per release, in their order, empty ones too.
   */
  lanes?: readonly ReleaseLane[];
  /**
   * Its groups start folded (the Releases page's, a release each): those
   * opened are kept instead of those folded.
   */
  foldedByDefault?: boolean;
  /**
   * Offers the Calendar layout though it's hidden app-wide
   * (`CALENDAR_LAYOUT_SHOWN`): the Releases page's, to try it there.
   */
  calendarLayout?: boolean;
  /** What New issue presets (a project's page: its project). */
  newIssue?: CommandParams<'issue.create'>;
  /** A quiet line in the header while nothing else is said there ("Syncing · 3 of 8 epics"). */
  status?: string;
  /**
   * Issues beyond the list that its filters reach (a project's Release: its
   * epics' issues done before the keep window), shown with it, each once.
   */
  more?: (filters: IssueFilters) => readonly Issue[];
  /** How many suggestions each row marks with `✦ N` (Triage's). */
  suggestedOf?: (issue: Issue) => number | undefined;
  /**
   * The view's own keys, before the lists' (Triage's `TRIAGE_KEYS`): run
   * with the row under the cursor and the selection.
   */
  ownKeys?: {
    ids: readonly CommandId[];
    run: (
      id: CommandId,
      focused: string | undefined,
      selected: string[],
    ) => void;
  };
  /** The view's own entries in a row's menu (Triage's Suggestions ▸). */
  rowMenu?: (key: string) => MenuEntry[];
  /**
   * Its Timeline has a burn-up (a project's Roadmap): View offers Burn-up
   * Line, given to `timeline` as `shown.lineStatus`.
   */
  burnupLine?: boolean;
}

/** The list's props a Timeline's rows take: everything but what they show. */
export type TimelineListProps = Omit<
  ComponentProps<typeof IssueListContainer>,
  'groups' | 'renderIssue'
>;

/** The list's rows, for a Timeline that draws them (My work's). */
export interface TimelineRows {
  /** As grouped, drafts first. */
  groups: IssueViewGroup[];
  /** The issues they show (drafts and what the filters let through). */
  issues: readonly Issue[];
}

/** What a Timeline narrows its own rows by: the filter bar's choices. */
export interface TimelineFilters {
  filters: IssueFilters;
  /** What Worked on and Release's Upcoming, Next and Late read. */
  context: FilterContext;
  /** Whom the people filter chose, for whose pace it reads. */
  people: { chosen: readonly string[]; me: string | null };
  /** View › Burn-up Line's status, for a burn-up's status line; else null. */
  lineStatus: string | null;
}

/** An issue list (My work, Triage, a project), as a grouped list or a board. */
export function IssuesPageContainer({
  list,
  ...props
}: IssuesPageContainerProps) {
  return <IssuesViewContainer {...props} read={useIssueList(list)} />;
}

/**
 * What a view of issues takes besides the stored list: any read of issues
 * (the Activity page's Standup), and what such a view brings of its own.
 */
type IssuesViewContainerProps = Omit<IssuesPageContainerProps, 'list'> & {
  /** The issues it shows, as read. */
  read: ReadResult<Issue[]>;
  /** A view of one day (Standup's): its day and stepper in the header. */
  day?: { label: string; stepper: CalendarStepperProps };
  /**
   * A grouping only this view offers, and its groups, first in View ›
   * Grouping and shown until another is picked (Standup's sections).
   */
  ownGrouping?: {
    value: IssueGrouping;
    /** Shown until another is picked (Standup's); false: only when picked (a handover's). */
    preferred?: boolean;
    /** Its groups, each with a quiet line at its header's end if it has one. */
    groups: (issues: Issue[]) => (IssueGroup<Issue> & { detail?: string })[];
  };
  /** A pill on an issue's row and card (a standup's `Worked on`). */
  tagOf?: (issue: Issue) => IssueRowTag | undefined;
  /** Over the issues: a notice about them (My work's before a day off). */
  notice?: ReactNode;
  /** Its header's views switch (My work's `My work | Standup`). */
  views?: HeaderViews;
};

/** A view of issues, as a grouped list, a board or a calendar. */
export function IssuesViewContainer({
  viewId,
  title,
  read,
  day,
  ownGrouping,
  tagOf,
  notice,
  views,
  withDrafts = false,
  keep,
  byProject = false,
  withPeople = false,
  storageKey,
  loading,
  empty,
  head,
  timeline,
  pinned,
  defaultMode = 'list',
  defaultGrouping,
  lanes,
  calendarLayout = CALENDAR_LAYOUT_SHOWN,
  foldedByDefault = false,
  newIssue,
  status,
  more,
  suggestedOf,
  ownKeys,
  rowMenu,
  burnupLine = false,
}: IssuesViewContainerProps) {
  const { shortcutFor, acceleratorFor, platform, keymap } = usePlatform();
  const panelToggle = usePanelToggle();
  const list = read;
  // Drafts first, in their own group, whoever they're for.
  const drafts = useIssueList('drafts');
  const now = useNow();
  const [mode, setMode] = usePersistentState<IssuesViewMode>(
    `${storageKey}.mode`,
    defaultMode,
  );
  const [folded, setFolded] = usePersistentState<string[]>(
    `${storageKey}.collapsed`,
    [],
  );
  // Folded by default: the groups opened are what's kept.
  const [opened, setOpened] = usePersistentState<string[]>(
    `${storageKey}.opened`,
    [],
  );
  const { selection, onSelectionChange, open } = useIssueSelection(viewId);
  // X, Space, ⌘↵, ⌘C and the row menu, as on every issue list.
  const issueKeys = useIssueListKeys({ selection, onSelectionChange, open });
  // The view's own keys and row menu entries before the lists'.
  const listKeys = {
    ...issueKeys,
    onKeyDown: (event: KeyboardEvent, focused: string | undefined) => {
      const own =
        ownKeys && viewCommandForKeyPress(event, platform, ownKeys.ids, keymap);
      if (own) {
        event.preventDefault();
        ownKeys.run(own, focused, [...selection]);
        return true;
      }
      return issueKeys.onKeyDown(event, focused);
    },
    onIssueMenu: (key: string, at: { x: number; y: number } | undefined) =>
      issueKeys.onIssueMenu(key, at, rowMenu?.(key)),
  };

  const projects = useStore('jira.projectList');
  const severalProjects = useMemo(
    () => new Set((list.data ?? []).map((issue) => issue.projectKey)).size > 1,
    [list.data],
  );
  const fetchAll = useStore('issues.fetchEverything');
  const progress = fetchProgress(fetchAll);
  // Display › Sync: the list's refreshes.
  const view = useIssueDisplay(
    viewId,
    () => [
      {
        label: 'Sync',
        submenu: () => [
          {
            label: COMMANDS['view.refresh'].title,
            accelerator: acceleratorFor('view.refresh'),
            run: () => void runCommand('view.refresh', undefined),
          },
          {
            label: fetchAll.running
              ? `Fetching Everything… ${progress}`
              : COMMANDS['issues.fetchEverything'].title,
            enabled: !fetchAll.running,
            run: () => void runCommand('issues.fetchEverything', undefined),
          },
        ],
        run: () => {},
      },
    ],
    ownGrouping ? [ownGrouping.value, ...SHARED_GROUPINGS] : undefined,
    () => yours,
    (ownGrouping?.preferred !== false ? ownGrouping?.value : undefined) ??
      defaultGrouping ??
      (byProject && severalProjects ? 'project' : undefined),
    // The Releases page's calendar places issues on their release's day.
    { burnupLine, calendarBy: lanes ? 'release' : undefined },
  );
  const { display } = view;

  useCommandHandler('issues.showList', () => setMode('list'));
  useCommandHandler('issues.showBoard', () => setMode('board'));
  useCommandHandler(
    'issues.showCalendar',
    () => setMode('calendar'),
    calendarLayout,
  );
  useCommandHandler(
    'issues.showTimeline',
    () => setMode('timeline'),
    !!timeline,
  );
  // A Timeline kept from a page that had one, on one that hasn't; a Bugs
  // view kept from before it was removed.
  // A Calendar kept from before it was hidden (CALENDAR_LAYOUT_SHOWN) too.
  const shownMode =
    (mode === 'timeline' && !timeline) ||
    (mode as string) === 'bugs' ||
    (mode === 'calendar' && !calendarLayout)
      ? 'list'
      : mode;

  const { sort } = view;
  const draftIssues = useMemo(
    () => (withDrafts ? sort(drafts.data ?? []) : []),
    [withDrafts, drafts.data, sort],
  );
  const filters = useIssueFilters(viewId);
  // The list, and what its filters reach beyond it.
  const listed = useMemo(() => {
    const own = list.data ?? [];
    const extra = more?.(filters.filters) ?? [];
    if (extra.length === 0) return own;
    const keys = new Set(own.map((issue) => issue.key));
    return [...own, ...extra.filter((issue) => !keys.has(issue.key))];
  }, [list.data, more, filters.filters]);
  const issues = useMemo(() => {
    const drafted = new Set(draftIssues.map((issue) => issue.key));
    return [
      ...draftIssues,
      ...sort(listed).filter(
        (issue) => !drafted.has(issue.key) && (!keep || keep(issue)),
      ),
    ];
  }, [listed, draftIssues, sort, keep]);

  // The command palette offers issue commands for the selected issues.
  const selected = issues.filter((issue) => selection.has(issue.key));
  usePaletteContext(
    selected.length === 0
      ? null
      : {
          kinds: ['issue'],
          count: selected.length,
          key: selected[0].key,
          type: selected[0].type,
          title: selected[0].summary,
          issueKeys: selected.map((issue) => issue.key),
        },
  );

  // Drafts apart; the rest by the view's grouping, in its status columns
  // (the app's, or one per Jira status) when grouped by status, or one per
  // project, by its name, or one per release, soonest first.
  const context = useFilterContext();
  const upcoming = useReleaseSchedule(now);
  const openRelease = (name: string) =>
    void runCommand('release.open', { name });
  const schedule = useMemo(
    () => (lanes ? { ...upcoming, lanes } : upcoming),
    [upcoming, lanes],
  );
  // The Releases page's calendar is of releases: filters of its own.
  const releaseCalendar = useReleaseCalendar(
    shownMode === 'calendar' ? lanes : undefined,
    upcoming.releases,
    now,
  );
  // Yours apart from drafts, and those the filter bar lets through (drafts
  // always show, in their own group).
  const yours = useMemo(() => {
    const drafted = new Set(draftIssues.map((issue) => issue.key));
    return issues.filter((issue) => !drafted.has(issue.key));
  }, [issues, draftIssues]);
  const keepReleases = releaseCalendar?.keep;
  const rest = useMemo(
    () =>
      keepReleases?.(yours) ??
      filterIssues(yours, filters.filters, now, context),
    [yours, keepReleases, filters.filters, now, context],
  );
  // Whose issues show, where they're anyone's (a project's page).
  const people = usePeopleFilter(viewId, withPeople && !releaseCalendar);
  const everyone = useMemo(() => epicPeople(yours), [yours]);
  // On the board, every status of your issues' projects (Empty Status
  // Columns, those checked), so a card can be dragged to any of them.
  const { emptyStatuses, boardGroups } = view;
  const columns = useMemo(
    () =>
      statusColumns(
        display.grouping,
        rest,
        shownMode === 'board' ? emptyStatuses(yours) : [],
      ),
    [display.grouping, rest, shownMode, yours, emptyStatuses],
  );
  const groups = useMemo<IssueViewGroup[]>(() => {
    // Pinned apart in the list; the board keeps every card in its column.
    const pin = pinned && shownMode === 'list' ? pinned : undefined;
    const held = pin ? rest.filter((issue) => pin.holds(issue, now)) : [];
    const others = pin ? rest.filter((issue) => !pin.holds(issue, now)) : rest;
    // A row as every list draws it, its pill where the view gives one.
    const item = (issue: Issue) => {
      const tag = tagOf?.(issue);
      const suggested = suggestedOf?.(issue);
      return {
        ...toViewItem(issue, now),
        ...(tag ? { tag } : {}),
        ...(suggested ? { suggested } : {}),
      };
    };
    const byGrouping =
      ownGrouping && display.grouping === ownGrouping.value
        ? ownGrouping.groups(others)
        : groupIssues(
            others,
            display.grouping,
            columns,
            projects ?? [],
            schedule,
          );
    // A board leaves out the columns unchecked under View › Columns.
    const grouped =
      shownMode === 'board' ? boardGroups(byGrouping, columns) : byGrouping;
    return [
      ...draftsGroup(draftIssues.map((issue) => toViewItem(issue, now))),
      ...(pin ? pin.group(held, now) : []),
      ...grouped.map((group) => ({
        ...group,
        issues: group.issues.map(item),
        ...releaseGroupOpen(group, openRelease),
      })),
    ];
  }, [
    rest,
    draftIssues,
    columns,
    display.grouping,
    projects,
    now,
    pinned,
    shownMode,
    ownGrouping,
    tagOf,
    suggestedOf,
    boardGroups,
    schedule,
  ]);

  // The groups folded: those kept, or, folded by default, all but those
  // opened.
  const collapsed = useMemo(
    () =>
      foldedByDefault
        ? groups.map((group) => group.id).filter((id) => !opened.includes(id))
        : folded,
    [foldedByDefault, groups, opened, folded],
  );
  const setCollapsed = (next: string[]) => {
    if (!foldedByDefault) return setFolded(next);
    // Those shown now open, and those opened before that aren't shown.
    const shown = new Set(groups.map((group) => group.id));
    setOpened([
      ...opened.filter((id) => !shown.has(id)),
      ...[...shown].filter((id) => !next.includes(id)),
    ]);
  };

  // The Calendar: drafts and what the filters let through, each drawn as
  // its row; its day in view, range and events (the view's options).
  // Each with its release's day, for Calendar By Release.
  const calendarIssues = useMemo(
    () => withReleaseDates([...draftIssues, ...rest], lanes, upcoming.releases),
    [draftIssues, rest, lanes, upcoming.releases],
  );
  const releaseDays = releaseCalendar?.days;
  const calendar = useIssueCalendar({
    enabled: shownMode === 'calendar',
    display,
    setDisplay: view.setDisplay,
    issues: calendarIssues,
    groups,
    now,
    dayReleases: releaseDays,
  });
  const isGrid = calendar.grid;
  // A day on its own: its releases' groups open with ↗, all unfolded at
  // first (the page's folds are its list's).
  const dayGroups = useMemo(
    () =>
      calendar.dayGroups.map((group) => ({
        ...group,
        ...releaseGroupOpen(group, openRelease),
      })),
    [calendar.dayGroups],
  );
  const [dayFolded, setDayFolded] = useState<string[]>([]);
  const calendarDay = shownMode === 'calendar' && !isGrid;

  // Enter / double-click: each issue's page, in a tab.
  const onActivate = (keys: string[]) => openIssues(keys);

  const phase = useLoaderVisible(list.status === 'loading');
  let body;
  // The list or board, once there are issues to show.
  let issuesView: ReactNode = null;
  if (phase !== 'content') {
    body = phase === 'loader' && (
      <Loader size="page" label={loading} detail="Fetching from Jira" />
    );
  } else if (list.status === 'error' && !list.data) {
    body = (
      <MessagePresenter
        title="Couldn’t load issues"
        detail={list.error}
        tone="error"
      />
    );
  } else if (shownMode === 'timeline' && timeline) {
    // Its own rows (a project's epics) or the list's, narrowed by the same
    // filters.
    issuesView = timeline(
      {
        selection,
        onSelectionChange,
        collapsed,
        onCollapsedChange: setCollapsed,
        onActivate,
        onIssueMenu: listKeys.onIssueMenu,
        onKeyDown: listKeys.onKeyDown,
        flat: display.grouping === 'none',
        outerScroll: !!head,
      },
      {
        filters: filters.filters,
        context,
        people: { chosen: people.chosen, me: people.me },
        lineStatus: burnupLine ? display.burnupStatus : null,
      },
      { groups, issues: calendarIssues },
    );
    body = (
      <KeyedListLayout
        list={issuesView}
        onListMouseDown={listKeys.onRegionMouseDown}
      />
    );
  } else if (
    // A calendar of releases has them to show whatever its issues.
    !releaseCalendar &&
    issues.length > 0 &&
    draftIssues.length + rest.length === 0
  ) {
    body = (
      <MessagePresenter
        title="No issues match these filters"
        detail="Change a filter, or clear them."
        tone="quiet"
      />
    );
  } else if (!releaseCalendar && issues.length === 0) {
    body = (
      <MessagePresenter
        title={empty.title}
        detail={list.error ?? empty.detail}
        tone={list.error ? 'error' : 'quiet'}
      />
    );
  } else if (
    calendarDay &&
    dayGroups.every((group) => group.issues.length === 0) &&
    !releaseDays?.[calendar.date]
  ) {
    body = (
      <MessagePresenter
        testId="calendar-day-empty"
        title={`Nothing on ${calendar.controls.title}`}
        detail={`No release ships that day and no issue is placed on it. Step to another day, or show the week or month, under ${calendar.controls.title}.`}
        tone="quiet"
      />
    );
  } else if (isGrid && !releaseCalendar && calendar.undated) {
    body = <MessagePresenter {...calendar.undatedMessage} tone="quiet" />;
  } else if (isGrid) {
    issuesView = (
      <IssueCalendarContainer
        issues={calendarIssues}
        items={calendar.items}
        range={calendar.range === 'week' ? 'week' : 'month'}
        by={calendar.by}
        date={calendar.date}
        onDateChange={calendar.setDate}
        events={calendar.events}
        today={isoDate(new Date(now))}
        selection={selection}
        onSelectionChange={onSelectionChange}
        onActivate={onActivate}
        onIssueMenu={listKeys.onIssueMenu}
        onKeyDown={listKeys.onKeyDown}
        onOpenDay={(date) => void runCommand('week.showDay', { date })}
        dayReleases={releaseDays}
        onOpenRelease={openRelease}
      />
    );
    body = (
      <KeyedListLayout
        list={issuesView}
        onListMouseDown={listKeys.onRegionMouseDown}
      />
    );
  } else {
    issuesView =
      shownMode === 'board' ? (
        <IssueBoardContainer
          groups={groups}
          selection={selection}
          onSelectionChange={onSelectionChange}
          onActivate={onActivate}
          onIssueMenu={listKeys.onIssueMenu}
          onKeyDown={listKeys.onKeyDown}
          columns={columns}
        />
      ) : (
        <IssueListContainer
          // A calendar's day on its own: its issues, as rows.
          groups={calendarDay ? dayGroups : groups}
          selection={selection}
          onSelectionChange={onSelectionChange}
          collapsed={calendarDay ? dayFolded : collapsed}
          onCollapsedChange={calendarDay ? setDayFolded : setCollapsed}
          onActivate={onActivate}
          onIssueMenu={listKeys.onIssueMenu}
          onKeyDown={listKeys.onKeyDown}
          flat={display.grouping === 'none'}
          // Under a head, the list scrolls with it.
          outerScroll={!!head}
        />
      );
    body = (
      <KeyedListLayout
        list={issuesView}
        onListMouseDown={listKeys.onRegionMouseDown}
      />
    );
  }

  // View, the calendar's period and the layout switch: in the header, or,
  // under a head (a project's page), in the filter bar, as an epic's page.
  const viewControls: IssueViewControls = {
    display: {
      open: view.menuOpen,
      buttonRef: view.menuButtonRef,
      onToggle: view.toggleMenu,
    },
    calendar: shownMode === 'calendar' ? calendar.controls : undefined,
    layout: {
      mode: shownMode,
      timeline: !!timeline,
      calendar: calendarLayout,
      onChange: (next) => void runCommand(VIEW_MODE_COMMANDS[next], undefined),
    },
  };

  const releaseBar = releaseCalendar?.bar(
    calendar.range,
    calendar.date,
    projects ?? [],
  );
  const barFilters = releaseCalendar?.filters ?? filters;
  const toolbar = (issues.length > 0 || !!head || !!day || !!releaseBar) && (
    <IssueFilterBarContainer
      issues={yours}
      filters={barFilters.filters}
      onToggle={barFilters.toggle}
      onClearField={(field) => barFilters.set(field, [])}
      onClearAll={barFilters.clear}
      subject={releaseBar?.subject}
      people={
        withPeople && !releaseBar
          ? {
              people: everyone,
              chosen: people.chosen,
              onToggle: people.toggle,
              onClear: people.clear,
            }
          : undefined
      }
      total={releaseBar?.total ?? issues.length}
      shown={releaseBar?.shown ?? draftIssues.length + rest.length}
      controls={head ? viewControls : undefined}
    />
  );

  const header = (
    <IssuesViewHeaderPresenter
      title={title}
      panelToggle={panelToggle}
      // A calendar steps as the Timesheet does: Today ‹ ›, its period, and
      // Day | Week | Month.
      day={
        day ??
        (shownMode === 'calendar'
          ? {
              label: calendar.controls.title,
              stepper: calendar.stepper,
              range: {
                value: calendar.range,
                onChange: calendar.stepper.onRangeChange,
              },
            }
          : undefined)
      }
      views={views}
      // A calendar of releases counts them in its bar.
      count={list.data && !releaseCalendar ? issues.length : undefined}
      controls={{
        onNewIssue: () => void runCommand('issue.create', newIssue),
        newIssueShortcut: shortcutFor('issue.create'),
        ...(head ? {} : viewControls),
      }}
      status={
        fetchAll.running
          ? `Fetching everything · ${progress.toLowerCase()}`
          : (fetchAll.error ?? status)
      }
    />
  );

  if (head) {
    return (
      <EpicPageLayout
        header={header}
        head={head.head}
        progress={head.progress}
        toolbar={toolbar}
        body={issuesView ?? body}
        fit={issuesView && (shownMode === 'board' || isGrid) ? 'fill' : 'flow'}
        onBodyMouseDown={listKeys.onRegionMouseDown}
      />
    );
  }
  return (
    <IssuesViewLayout
      toolbar={toolbar}
      header={header}
      notice={notice}
      body={body}
    />
  );
}
