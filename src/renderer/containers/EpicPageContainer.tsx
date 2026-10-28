import { usePlatform } from '../hooks/usePlatform';
import { isDraftIssueKey } from '../../shared/new-issue';
import { useMemo, useState, type ReactNode } from 'react';
import type { IssueDetails } from '../../shared/data/queries';
import { formatPoints } from '../../shared/epic';
import { epicPeople } from '../../shared/epic-people';
import {
  epicTimeline,
  PACE_MIN_FINISHED,
  PACE_WEEKS,
  type TimelinePace,
} from '../../shared/epic-timeline';
import { dayStart } from '../../shared/calendar';
import { formatDayMonth, formatDayTitle, plural } from '../../shared/format';
import { leadParagraph } from '../../shared/markdown';
import {
  epicTone,
  groupIssues,
  statusColumns,
  statusView,
} from '../../shared/workflow';
import { epicIssuesLoading, useEpicPage } from '../data/useEpicPage';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { IssueUnavailablePresenter } from '../presenters/IssueUnavailablePresenter';
import { openIssues } from '../hooks/openIssues';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useEpicPeopleFilter } from '../hooks/useEpicPeopleFilter';
import { useTimelineViewport } from '../hooks/useTimelineViewport';
import { useIssueDisplay } from '../hooks/useIssueDisplay';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { epicCursorView, useIssueCursor } from '../hooks/useIssueCursor';
import { useIssueListKeys } from '../hooks/useIssueListKeys';
import { useIssueSelection } from '../hooks/useIssueSelection';
import { useNow } from '../hooks/useNow';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { usePersistentState } from '../hooks/usePersistentState';
import { EpicPageLayout } from '../layouts/EpicPageLayout';
import { EpicTimelineLayout } from '../layouts/EpicTimelineLayout';
import { EpicBurnupPresenter } from '../presenters/EpicBurnupPresenter';
import { EpicHeadPresenter } from '../presenters/EpicHeadPresenter';
import { EpicProgressPresenter } from '../presenters/EpicProgressPresenter';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import { KeyHintsContainer } from './KeyHintsContainer';
import { MessagePresenter } from '../presenters/MessagePresenter';
import {
  TimelineHeadPresenter,
  TimelineRowPresenter,
} from '../presenters/TimelineRowPresenter';
import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import { Loader } from '../primitives';
import {
  draftsGroup,
  toViewItem,
  type IssueViewGroup,
} from '../view/issueShape';
import type { IssueViewControls } from '../presenters/IssueViewControlsPresenter';
import { IssueFilterBarContainer } from './IssueFilterBarContainer';
import { useIssueFilters } from '../hooks/useIssueFilters';
import { filterIssues } from '../../shared/issue-filters';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueListContainer } from './IssueListContainer';

/**
 * An epic's own page, in its tab: the breadcrumb, title, summary, labels and
 * progress over its issues (all of them, from Jira) as a grouped list, a
 * board or a timeline (burn-up and Gantt), switched, ordered and displayed from the header as My work's are
 * (display options of the view `epic`, shared by every epic). Its Releases,
 * Details, Development and Links are the right panel (`IssueRailContainer`).
 */
export function EpicPageContainer({
  issueKey,
  details,
  header,
}: {
  issueKey: string;
  details: IssueDetails;
  /** The issue page's header; given New issue. */
  header: (controls?: IssueViewControls) => ReactNode;
}) {
  const { shortcutFor } = usePlatform();
  const epic = useEpicPage(issueKey);
  const now = useNow();
  const linkFor = useIssueLinks();
  const [mode, setMode] = usePersistentState<IssuesViewMode>(
    'relay.epic.mode',
    'list',
  );
  // No Epic or Parent grouping: every issue here shares both.
  // Its board's statuses: those of its issues' projects and its own.
  const view = useIssueDisplay(
    'epic',
    undefined,
    ['status', 'statusGroup', 'none'],
    () => [...all, { projectKey: details.issue.projectKey }],
  );
  const { display, sort } = view;
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.epic.collapsed',
    [],
  );
  // The header's list / board switch runs the view commands, as My work's.
  useCommandHandler('issues.showList', () => setMode('list'));
  useCommandHandler('issues.showBoard', () => setMode('board'));
  useCommandHandler('issues.showTimeline', () => setMode('timeline'));
  const { weekStartsOn } = useCalendarPrefs();
  // The selected issue shows in the right panel (EpicPanelContainer).
  const { selection, onSelectionChange, open } = useIssueSelection(
    epicCursorView(issueKey),
  );
  // X, Space, ⌘↵, ⌘C and the row and card menus, as on every issue list.
  // Peek shows the issue in this page's right panel.
  const [, setIssueCursor] = useIssueCursor();
  const listKeys = useIssueListKeys({
    selection,
    onSelectionChange,
    open,
    peek: (key) => {
      void runCommand('tabs.visit', { key });
      setIssueCursor({ view: epicCursorView(issueKey), key });
      void runCommand('view.showInspector', undefined);
      void runCommand('panel.showIssue', undefined);
    },
  });

  // All its issues (the counts), those the filter bar lets through (its
  // people, then its fields), in the view's order.
  const all = useMemo(() => epic.data?.children ?? [], [epic.data]);
  const people = useEpicPeopleFilter(issueKey);
  const filters = useIssueFilters(`epic:${issueKey}`);
  const everyone = useMemo(() => epicPeople(all), [all]);
  // Drafts always show, whoever they're for and whatever they are: their
  // own column is how they're found before they're published.
  const theirs = useMemo(() => {
    const chosen = filterIssues(all, filters.filters, now);
    const shown = new Set(chosen.map((child) => child.key));
    return [
      ...chosen,
      ...all.filter(
        (child) => isDraftIssueKey(child.key) && !shown.has(child.key),
      ),
    ];
  }, [all, filters.filters, now]);
  const children = useMemo(() => sort(theirs), [theirs, sort]);
  const progress = epic.data?.progress;
  const { issue } = details;

  // The command palette offers issue commands for the selected issues,
  // else for the epic itself.
  const selected = children.filter((child) => selection.has(child.key));
  usePaletteContext(
    selected.length === 0
      ? {
          kinds: ['issue'],
          count: 1,
          key: issueKey,
          type: issue.type,
          title: issue.summary,
          issueKeys: [issueKey],
          page: true,
        }
      : {
          kinds: ['issue'],
          count: selected.length,
          key: selected[0].key,
          type: selected[0].type,
          title: selected[0].summary,
          issueKeys: selected.map((child) => child.key),
        },
  );

  // Drafts first, in their own group (as My work's); the rest grouped as
  // the view says, by status in workflow order: the epic's columns (Blocked
  // split out), or one per Jira status.
  const rest = useMemo(
    () => children.filter((child) => !isDraftIssueKey(child.key)),
    [children],
  );
  // On the board, every status of the epic's projects (Empty Status
  // Columns, those checked), so a card can be dragged to any of them.
  const { emptyStatuses } = view;
  const columns = useMemo(
    () =>
      statusColumns(
        display.grouping,
        rest,
        mode === 'board'
          ? emptyStatuses([...all, { projectKey: issue.projectKey }])
          : [],
      ),
    [display.grouping, rest, mode, all, issue.projectKey, emptyStatuses],
  );
  const groups = useMemo<IssueViewGroup[]>(() => {
    const item = (child: (typeof children)[number]) => toViewItem(child, now);
    return [
      ...draftsGroup(
        children.filter((child) => isDraftIssueKey(child.key)).map(item),
      ),
      ...groupIssues(rest, display.grouping, columns).map((group) => ({
        ...group,
        issues: group.issues.map(item),
      })),
    ];
  }, [children, rest, columns, display.grouping, now]);

  // The Timeline: every issue's weeks, with the epic's due date as target.
  const timeline = useMemo(
    () =>
      mode === 'timeline'
        ? epicTimeline(theirs, {
            now,
            target: details.dueDate,
            weekStartsOn,
          })
        : null,
    [mode, theirs, now, details.dueDate, weekStartsOn],
  );

  // The Gantt's zoom and sideways scroll (pinch, ⌘-scroll, ⌥⌘= ⌥⌘− ⌥⌘0).
  const [gantt, setGantt] = useState<HTMLDivElement | null>(null);
  useTimelineViewport(timeline ? gantt : null, timeline?.weeks.length ?? 0);

  // Enter / double-click: each issue's page, in a tab.
  const onActivate = (keys: string[]) => openIssues(keys);

  // Its issues never fetched: the issue page's loader carries on while they
  // come (one loader, `issue:KEY`); else why they aren't here, in its place.
  const never = epic.syncedAt === null && all.length === 0;
  const phase = useLoaderVisible(epicIssuesLoading(epic), `issue:${issueKey}`);
  if (phase !== 'content') {
    return (
      <>
        {header()}
        {phase === 'loader' && (
          <Loader
            size="page"
            label="Loading issue"
            detail="Fetching from Jira"
          />
        )}
      </>
    );
  }
  if (never) {
    return (
      <>
        {header()}
        <IssueUnavailablePresenter issueKey={issueKey} error={epic.error} />
      </>
    );
  }

  let body: ReactNode;
  if (all.length === 0) {
    body = (
      <MessagePresenter
        title="No issues in this epic"
        detail={epic.error ?? 'Issues added to it in Jira show up here.'}
        tone={epic.error ? 'error' : 'quiet'}
      />
    );
  } else if (theirs.length === 0) {
    body = (
      <MessagePresenter
        title="No issues match these filters"
        detail="Change a filter, or clear them."
        tone="quiet"
      />
    );
  } else if (timeline) {
    const unit = (amount: number) =>
      timeline.unit === 'points'
        ? `${formatPoints(amount)} pts`
        : plural(amount, 'issue');
    const inProgress =
      progress?.buckets.find((part) => part.bucket === 'inProgress')?.amount ??
      0;
    const pace = timeline.pace;
    // The people filter narrows the pace too: say whose it is.
    const whose: PaceOf =
      people.chosen.length === 0
        ? 'this'
        : people.chosen.length === 1 && people.chosen[0] === people.me
          ? 'your'
          : 'their';
    body = (
      <EpicTimelineLayout
        ganttRef={setGantt}
        chart={
          <EpicBurnupPresenter
            summary={[
              `${unit(timeline.scopeNow)} scope`,
              `${formatPoints(timeline.doneNow)} done`,
              inProgress > 0 && `${formatPoints(inProgress)} in progress`,
            ]
              .filter(Boolean)
              .join(' · ')}
            label={`Burn-up: ${formatPoints(timeline.doneNow)} of ${unit(timeline.scopeNow)} done`}
            lines={[
              {
                key: 'scope',
                tone: 'muted',
                style: 'dashed',
                points: timeline.scope,
              },
              {
                key: 'done',
                tone: 'sel',
                style: 'solid',
                points: timeline.done,
                area: true,
              },
              {
                key: 'pace',
                tone: 'sel',
                style: 'dotted',
                points: timeline.projection,
              },
            ]}
            markers={[
              { key: 'today', x: timeline.today, tone: 'sel' },
              ...(timeline.target
                ? [
                    {
                      key: 'target',
                      x: timeline.target.x,
                      tone: 'bad' as const,
                      dashed: true,
                    },
                  ]
                : []),
            ]}
            bands={[{ key: 'range', tone: 'sel', points: timeline.band }]}
            regions={
              timeline.target && timeline.target.x < 1
                ? [
                    {
                      key: 'late',
                      from: timeline.target.x,
                      to: 1,
                      tone: 'bad',
                    },
                  ]
                : []
            }
            stops={timeline.stops.map((stop, index) => ({
              key: stop.day,
              x: stop.x,
              title: stop.projected
                ? `${formatDayMonth(dayStart(stop.day))} at ${whose} pace`
                : index === timeline.stops.length - 1 ||
                    timeline.stops[index + 1]?.projected
                  ? 'Today'
                  : `Week of ${formatDayMonth(dayStart(stop.day))}`,
              rows: [
                {
                  label: 'Done',
                  value: unit(stop.done),
                  tone: 'sel',
                },
                { label: 'Scope', value: unit(stop.scope), tone: 'muted' },
                {
                  label: 'Left',
                  value: unit(Math.max(0, stop.scope - stop.done)),
                  tone: 'muted',
                },
              ],
              dots: [
                { y: stop.doneY, tone: 'sel' },
                { y: stop.scopeY, tone: 'muted' },
              ],
            }))}
            legend={[
              {
                key: 'done',
                tone: 'sel',
                line: 'solid',
                label: 'Done',
                value: unit(timeline.doneNow),
              },
              {
                key: 'scope',
                tone: 'muted',
                line: 'dashed',
                label: 'Scope',
                value: unit(timeline.scopeNow),
              },
              ...(timeline.projection.length > 1
                ? [
                    {
                      key: 'pace',
                      tone: 'sel' as const,
                      line: 'dotted' as const,
                      label: 'Pace',
                    },
                  ]
                : []),
              ...(timeline.target
                ? [
                    {
                      key: 'target',
                      tone: 'bad' as const,
                      line: 'dashed' as const,
                      label: `Target ${formatDayMonth(dayStart(timeline.target.day))}`,
                    },
                  ]
                : []),
            ]}
            pace={paceText(
              pace,
              whose,
              (day) => formatDayTitle(dayStart(day), now, { otherYear: true }),
              // With its year when it isn't this year's.
              (day) =>
                formatDayMonth(dayStart(day), {
                  year:
                    new Date(dayStart(day)).getFullYear() !==
                    new Date(now).getFullYear(),
                }),
            )}
            paceDetail={
              pace && (pace.kind === 'at' || pace.kind === 'thin')
                ? `Based on ${plural(pace.finished, 'issue')} done in the last ${PACE_WEEKS} weeks${whose === 'this' ? '' : ' by the people chosen'}; ${unit(pace.left)} left.${pace.kind === 'thin' ? ` A date needs at least ${PACE_MIN_FINISHED}.` : ''}`
                : undefined
            }
          />
        }
        head={
          <TimelineHeadPresenter
            weeks={timeline.weeks.map((week) =>
              formatDayMonth(dayStart(week.day)),
            )}
          />
        }
        rows={
          <IssueListContainer
            groups={groups}
            selection={selection}
            onSelectionChange={onSelectionChange}
            collapsed={collapsed}
            onCollapsedChange={setCollapsed}
            onActivate={onActivate}
            onIssueMenu={listKeys.onIssueMenu}
            onKeyDown={listKeys.onKeyDown}
            flat={display.grouping === 'none'}
            outerScroll
            renderIssue={(item, state) => (
              <TimelineRowPresenter
                issueKey={item.issueKey}
                title={item.title}
                keyLink={linkFor(item.issueKey)}
                weeks={timeline.weeks.length}
                today={timeline.today}
                bar={timeline.bars[item.issueKey]}
                selected={state.selected}
                focused={state.focused}
              />
            )}
          />
        }
      />
    );
  } else if (mode === 'board') {
    body = (
      <IssueBoardContainer
        groups={groups}
        selection={selection}
        onSelectionChange={onSelectionChange}
        onActivate={onActivate}
        onIssueMenu={listKeys.onIssueMenu}
        onKeyDown={listKeys.onKeyDown}
        columns={columns}
      />
    );
  } else {
    body = (
      <IssueListContainer
        groups={groups}
        selection={selection}
        onSelectionChange={onSelectionChange}
        collapsed={collapsed}
        onCollapsedChange={setCollapsed}
        onActivate={onActivate}
        onIssueMenu={listKeys.onIssueMenu}
        onKeyDown={listKeys.onKeyDown}
        flat={display.grouping === 'none'}
        outerScroll
      />
    );
  }

  // `10 issues · 27 pts`; points only when some issue has them.
  const size =
    epic.data && all.length > 0
      ? [
          plural(all.length, 'issue'),
          progress?.unit === 'points' && `${formatPoints(progress.total)} pts`,
        ]
          .filter(Boolean)
          .join(' · ')
      : undefined;

  return (
    <EpicPageLayout
      header={header({
        onNewIssue: () =>
          void runCommand('issue.create', { epicKey: issueKey }),
        newIssueShortcut: shortcutFor('issue.create'),
      })}
      head={
        <EpicHeadPresenter
          title={issue.summary || issueKey}
          tone={epicTone(issueKey)}
          summary={leadParagraph(details.description ?? '')}
          linkFor={linkFor}
        />
      }
      labels={
        <IssueLabelsPresenter
          status={statusView(issue.status)}
          assignee={details.assignee}
          assigneeRole="Lead"
          target={
            details.dueDate
              ? formatDayTitle(dayStart(details.dueDate), now, {
                  otherYear: true,
                })
              : undefined
          }
          fixVersions={details.fixVersions}
          size={size}
        />
      }
      progress={
        progress &&
        progress.total > 0 && (
          <EpicProgressPresenter
            label={`${Math.round(progress.done * 100)}% done`}
            percent={`${Math.round(progress.done * 100)}%`}
            // To do is the track the others leave.
            segments={progress.buckets
              .filter((part) => part.bucket !== 'todo')
              .map((part) => ({
                key: part.bucket,
                tone: part.tone,
                fraction: part.amount / progress.total,
              }))}
            legend={progress.legend.map((part, index) => ({
              key: part.bucket,
              tone: part.bucket === 'todo' ? 'track' : part.tone,
              // `Done 5 pts · Review 3`: the unit once, on the first.
              label: `${part.label} ${formatPoints(part.amount)}${
                index === 0 && progress.unit === 'points' ? ' pts' : ''
              }`,
            }))}
          />
        )
      }
      toolbar={
        <IssueFilterBarContainer
          issues={all}
          filters={filters.filters}
          onToggle={filters.toggle}
          onClearField={(field) => filters.set(field, [])}
          onClearAll={filters.clear}
          people={{
            people: everyone,
            chosen: people.chosen,
            onToggle: people.toggle,
            onClear: people.clear,
          }}
          total={all.length}
          shown={theirs.length}
          controls={{
            display: {
              open: view.menuOpen,
              buttonRef: view.menuButtonRef,
              onToggle: view.toggleMenu,
            },
            layout: {
              mode,
              timeline: true,
              onChange: (next) =>
                void runCommand(
                  next === 'list'
                    ? 'issues.showList'
                    : next === 'board'
                      ? 'issues.showBoard'
                      : 'issues.showTimeline',
                  undefined,
                ),
            },
          }}
        />
      }
      body={body}
      keys={all.length > 0 && <KeyHintsContainer hints={listKeys.hints} />}
      fit={mode === 'board' ? 'fill' : 'flow'}
    />
  );
}

type PaceOf = 'this' | 'your' | 'their';

/**
 * `At this pace: 24 Nov (18 Nov – 2 Dec)`, `… (3 Mar 2027 at the
 * earliest)`, `At your pace: …`, or why there's no date.
 */
function paceText(
  pace: TimelinePace | null,
  whose: PaceOf,
  day: (iso: string) => string,
  short: (iso: string) => string,
) {
  const lead = `At ${whose} pace`;
  switch (pace?.kind) {
    case 'at': {
      // The fastest and slowest weeks' finish, when they differ: the band.
      // A week with nothing done gives no latest, only the earliest.
      const range =
        pace.late === undefined
          ? ` (${short(pace.early)} at the earliest)`
          : pace.early !== pace.late
            ? ` (${short(pace.early)} – ${short(pace.late)})`
            : '';
      return `${lead}: ${day(pace.day)}${range}`;
    }
    case 'thin':
      return `${lead}: too little done lately to give a date`;
    case 'stalled':
      return `${lead}: nothing done in the last ${PACE_WEEKS} weeks`;
    case 'done':
      return 'All done';
    default:
      return undefined;
  }
}
