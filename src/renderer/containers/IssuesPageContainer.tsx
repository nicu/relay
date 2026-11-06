import { usePlatform } from '../hooks/usePlatform';
import { filterIssues } from '../../shared/issue-filters';
import { useIssueFilters } from '../hooks/useIssueFilters';
import { usePeopleFilter } from '../hooks/usePeopleFilter';
import { epicPeople } from '../../shared/epic-people';
import { IssueFilterBarContainer } from './IssueFilterBarContainer';
import { useMemo, type ComponentProps, type ReactNode } from 'react';
import { COMMANDS, type CommandParams } from '../../shared/commands';
import { groupIssues, statusColumns } from '../../shared/workflow';
import type { Issue } from '../../shared/data/models';
import type { IssueListView } from '../../shared/data/queries';
import { useIssueList } from '../data/useIssueList';
import { useWorkedOn } from '../data/useWorkedOn';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueDisplay } from '../hooks/useIssueDisplay';
import { useIssueListKeys } from '../hooks/useIssueListKeys';
import { useIssueSelection } from '../hooks/useIssueSelection';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { openIssues } from '../hooks/openIssues';
import { useStore } from '../hooks/useStore';
import { useTimelineZoomControls } from '../hooks/useTimelineViewport';
import { useIssueCalendar } from '../hooks/useIssueCalendar';
import { useListHints } from '../hooks/useListHints';
import { IssueCalendarContainer } from './IssueCalendarContainer';
import { isoDate, parseIsoDate } from '../../shared/calendar';
import { issuesByDay } from '../../shared/issue-calendar';
import { formatDay } from '../../shared/format';
import { EpicPageLayout } from '../layouts/EpicPageLayout';
import { IssuesViewLayout } from '../layouts/IssuesViewLayout';
import { KeyedListLayout } from '../layouts/KeyedListLayout';
import { KeyHintsContainer } from './KeyHintsContainer';
import { IssuesViewHeaderPresenter } from '../presenters/IssuesViewHeaderPresenter';
import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueListContainer } from './IssueListContainer';
import { VIEW_MODE_COMMANDS } from '../view-models/epicPage';
import { fetchProgress } from '../view-models/fetchEverything';
import {
  draftsGroup,
  toViewItem,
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
   * Its Timeline, drawn from the list's props (a project's Roadmap): the
   * layout switch offers it, as an epic's page does.
   */
  timeline?: (list: TimelineListProps) => ReactNode;
  /**
   * Issues pinned over the list's groups in one of their own (a project's
   * Unclaimed): those `holds` takes leave their groups; on the board they
   * stay in their columns.
   */
  pinned?: {
    holds: (issue: Issue) => boolean;
    group: (issues: Issue[], now: number) => IssueViewGroup[];
  };
  /** The view it opens in until one is chosen (`list`). */
  defaultMode?: IssuesViewMode;
  /** What New issue presets (a project's page: its project). */
  newIssue?: CommandParams<'issue.create'>;
  /** A quiet line in the header while nothing else is said there ("Syncing · 3 of 8 epics"). */
  status?: string;
}

/** The list's props a Timeline's rows take: everything but what they show. */
export type TimelineListProps = Omit<
  ComponentProps<typeof IssueListContainer>,
  'groups' | 'renderIssue'
>;

/** An issue list (My work, Triage), as a grouped list or a board. */
export function IssuesPageContainer({
  viewId,
  title,
  list: listView,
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
  newIssue,
  status,
}: IssuesPageContainerProps) {
  const { shortcutFor, acceleratorFor } = usePlatform();
  const zoom = useTimelineZoomControls();
  const list = useIssueList(listView);
  // Drafts first, in their own group, whoever they're for.
  const drafts = useIssueList('drafts');
  const now = useNow();
  const [mode, setMode] = usePersistentState<IssuesViewMode>(
    `${storageKey}.mode`,
    defaultMode,
  );
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    `${storageKey}.collapsed`,
    [],
  );
  const { selection, onSelectionChange, open } = useIssueSelection(viewId);
  // X, Space, ⌘↵, ⌘C and the row menu, as on every issue list.
  const listKeys = useIssueListKeys({ selection, onSelectionChange, open });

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
      // The Calendar's: the feed's days out of office on its days.
      ...(shownMode === 'calendar'
        ? [
            {
              label: COMMANDS['issues.toggleCalendarEvents'].title,
              checked: display.calendarEvents,
              run: () =>
                void runCommand('issues.toggleCalendarEvents', undefined),
            },
          ]
        : []),
    ],
    undefined,
    () => yours,
    byProject && severalProjects ? 'project' : undefined,
  );
  const { display } = view;

  useCommandHandler('issues.showList', () => setMode('list'));
  useCommandHandler('issues.showBoard', () => setMode('board'));
  useCommandHandler('issues.showCalendar', () => setMode('calendar'));
  useCommandHandler(
    'issues.showTimeline',
    () => setMode('timeline'),
    !!timeline,
  );
  // A Timeline kept from a page that had one, on one that hasn't.
  const shownMode = mode === 'timeline' && !timeline ? 'list' : mode;
  // The Calendar's day in view, range and events (the view's options).
  const calendar = useIssueCalendar({
    enabled: shownMode === 'calendar',
    display,
    setDisplay: view.setDisplay,
  });

  const { sort } = view;
  const draftIssues = useMemo(
    () => (withDrafts ? sort(drafts.data ?? []) : []),
    [withDrafts, drafts.data, sort],
  );
  const issues = useMemo(() => {
    const drafted = new Set(draftIssues.map((issue) => issue.key));
    return [
      ...draftIssues,
      ...sort(list.data ?? []).filter(
        (issue) => !drafted.has(issue.key) && (!keep || keep(issue)),
      ),
    ];
  }, [list.data, draftIssues, sort, keep]);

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
  // project, by its name.
  const filters = useIssueFilters(viewId);
  const workedOn = useWorkedOn();
  // Yours apart from drafts, and those the filter bar lets through (drafts
  // always show, in their own group).
  const yours = useMemo(() => {
    const drafted = new Set(draftIssues.map((issue) => issue.key));
    return issues.filter((issue) => !drafted.has(issue.key));
  }, [issues, draftIssues]);
  const rest = useMemo(
    () => filterIssues(yours, filters.filters, now, workedOn),
    [yours, filters.filters, now, workedOn],
  );
  // Whose issues show, where they're anyone's (a project's page).
  const people = usePeopleFilter(viewId, withPeople);
  const everyone = useMemo(() => epicPeople(yours), [yours]);
  // On the board, every status of your issues' projects (Empty Status
  // Columns, those checked), so a card can be dragged to any of them.
  const { emptyStatuses } = view;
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
    const held = pin ? rest.filter(pin.holds) : [];
    const others = pin ? rest.filter((issue) => !pin.holds(issue)) : rest;
    return [
      ...draftsGroup(draftIssues.map((issue) => toViewItem(issue, now))),
      ...(pin ? pin.group(held, now) : []),
      ...groupIssues(others, display.grouping, columns, projects ?? []).map(
        (group) => ({
          ...group,
          issues: group.issues.map((issue) => toViewItem(issue, now)),
        }),
      ),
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
  ]);

  // Enter / double-click: each issue's page, in a tab.
  const onActivate = (keys: string[]) => openIssues(keys);

  // The Calendar: drafts and what the filters let through, each drawn as
  // its row; a day on its own (its "+N") as a list of those rows.
  const calendarIssues = useMemo(
    () => [...draftIssues, ...rest],
    [draftIssues, rest],
  );
  const calendarItems = useMemo(
    () =>
      new Map(
        groups.flatMap((group) =>
          group.issues.map((item) => [item.issueKey, item] as const),
        ),
      ),
    [groups],
  );
  const dayGroups = useMemo<IssueViewGroup[]>(() => {
    if (shownMode !== 'calendar' || calendar.range !== 'day') return [];
    const due = issuesByDay(calendarIssues, [calendar.date]).get(calendar.date);
    return [
      {
        id: `day:${calendar.date}`,
        title: formatDay(parseIsoDate(calendar.date)),
        marker: { kind: 'dot', tone: 'muted' },
        issues: (due ?? []).map((issue) => toViewItem(issue, now)),
      },
    ];
  }, [shownMode, calendar.range, calendar.date, calendarIssues, now]);

  // The grid's keys: the list's, with the calendar's own.
  const { hint } = useListHints();
  const calendarHints = [
    { keys: ['←', '→', '↑', '↓'], label: 'Day' },
    ...listKeys.hints.filter((one) => one.label !== 'Move'),
    ...hint('issue.dueDateEarlier', 'Due earlier'),
    ...hint('issue.dueDateLater', 'Due later'),
  ];
  const isGrid = shownMode === 'calendar' && calendar.range !== 'day';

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
    // Its own rows (a project's epics), whatever the filters let through.
    issuesView = timeline({
      selection,
      onSelectionChange,
      collapsed,
      onCollapsedChange: setCollapsed,
      onActivate,
      onIssueMenu: listKeys.onIssueMenu,
      onKeyDown: listKeys.onKeyDown,
      outerScroll: !!head,
    });
    body = (
      <KeyedListLayout
        list={issuesView}
        keys={<KeyHintsContainer hints={listKeys.hints} />}
        onListMouseDown={listKeys.onRegionMouseDown}
      />
    );
  } else if (issues.length > 0 && draftIssues.length + rest.length === 0) {
    body = (
      <MessagePresenter
        title="No issues match these filters"
        detail="Change a filter, or clear them."
        tone="quiet"
      />
    );
  } else if (issues.length === 0) {
    body = (
      <MessagePresenter
        title={empty.title}
        detail={list.error ?? empty.detail}
        tone={list.error ? 'error' : 'quiet'}
      />
    );
  } else if (shownMode === 'calendar' && calendar.range !== 'day') {
    issuesView = (
      <IssueCalendarContainer
        issues={calendarIssues}
        items={calendarItems}
        range={calendar.range}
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
      />
    );
    body = (
      <KeyedListLayout
        list={issuesView}
        keys={<KeyHintsContainer hints={calendarHints} />}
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
          groups={shownMode === 'calendar' ? dayGroups : groups}
          selection={selection}
          onSelectionChange={onSelectionChange}
          collapsed={collapsed}
          onCollapsedChange={setCollapsed}
          onActivate={onActivate}
          onIssueMenu={listKeys.onIssueMenu}
          onKeyDown={listKeys.onKeyDown}
          flat={display.grouping === 'none'}
          // Under a head, the list scrolls with the page.
          outerScroll={!!head}
        />
      );
    body = (
      <KeyedListLayout
        list={issuesView}
        keys={<KeyHintsContainer hints={listKeys.hints} />}
        onListMouseDown={listKeys.onRegionMouseDown}
      />
    );
  }

  const toolbar = issues.length > 0 && (
    <IssueFilterBarContainer
      issues={yours}
      filters={filters.filters}
      onToggle={filters.toggle}
      onClearField={(field) => filters.set(field, [])}
      onClearAll={filters.clear}
      people={
        withPeople
          ? {
              people: everyone,
              chosen: people.chosen,
              onToggle: people.toggle,
              onClear: people.clear,
            }
          : undefined
      }
      total={issues.length}
      shown={draftIssues.length + rest.length}
    />
  );

  const header = (
    <IssuesViewHeaderPresenter
      title={title}
      count={list.data ? issues.length : undefined}
      controls={{
        onNewIssue: () => void runCommand('issue.create', newIssue),
        newIssueShortcut: shortcutFor('issue.create'),
        display: {
          open: view.menuOpen,
          buttonRef: view.menuButtonRef,
          onToggle: view.toggleMenu,
        },
        zoom: shownMode === 'timeline' ? zoom : undefined,
        calendar: shownMode === 'calendar' ? calendar.controls : undefined,
        layout: {
          mode: shownMode,
          timeline: !!timeline,
          calendar: true,
          onChange: (next) =>
            void runCommand(VIEW_MODE_COMMANDS[next], undefined),
        },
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
        keys={
          issuesView && (
            <KeyHintsContainer
              hints={isGrid ? calendarHints : listKeys.hints}
            />
          )
        }
        fit={issuesView && (shownMode === 'board' || isGrid) ? 'fill' : 'flow'}
        onBodyMouseDown={listKeys.onRegionMouseDown}
      />
    );
  }
  return <IssuesViewLayout toolbar={toolbar} header={header} body={body} />;
}
