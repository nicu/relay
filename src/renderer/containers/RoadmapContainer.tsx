import { useMemo, useState, type ComponentProps, type ReactNode } from 'react';
import { dayStart } from '../../shared/calendar';
import type {
  EpicChild,
  IssueListView,
  ProjectEpic,
} from '../../shared/data/queries';
import { epicProgress } from '../../shared/epic';
import { paceOf } from '../../shared/epic-page';
import { epicTimeline } from '../../shared/epic-timeline';
import { formatDayMonth } from '../../shared/format';
import { filterIssues } from '../../shared/issue-filters';
import {
  roadmapGroups,
  roadmapTip,
  type ProjectRoadmap,
} from '../../shared/project-roadmap';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { usePersistentState } from '../hooks/usePersistentState';
import { useStatusLine } from '../hooks/useStatusLine';
import { useTimelineViewport } from '../hooks/useTimelineViewport';
import { EpicTimelineLayout } from '../layouts/EpicTimelineLayout';
import { EpicBurnupPresenter } from '../presenters/EpicBurnupPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import {
  TimelineHeadPresenter,
  TimelineRowPresenter,
} from '../presenters/TimelineRowPresenter';
import type { IssueLinkActions } from '../primitives';
import { epicBurnupView, epicProgressView } from '../view-models/epicPage';
import { toViewItem } from '../view-models/issueRow';
import { IssueListContainer } from './IssueListContainer';
import type { TimelineFilters } from '../view-models/issuesView';

/**
 * A Roadmap (a project's, a release's): a burn-up (created against
 * resolved) over a row per epic on the epic Timeline's weeks, grouped by
 * how each is doing; each epic folds out its issues, a step in, each with
 * its own bar, and the issues in none sit in No epic. The rows are the
 * list's, so selection, keys (→ ← fold), menus and the right panel are the
 * page's. Both show what the page's filters let through: the
 * burn-up their issues, the rows the epics holding any, each from those
 * (`filterRoadmapEpics`, done by the caller). View › Burn-up Line adds the
 * issues that reached a status, as an epic's.
 */
export function RoadmapContainer({
  epics: kept,
  loose = NONE,
  folds,
  hasEpics,
  roadmap,
  issues,
  historyList,
  target,
  now,
  empty,
  linkFor,
  list,
  shown,
}: {
  /** The epics the filters leave, each with the issues they let through. */
  epics: readonly ProjectEpic[] | undefined;
  /** The issues in none of them the filters let through (`roadmapLoose`). */
  loose?: readonly EpicChild[];
  /**
   * Where the epics folded the other way from `openByDefault` are kept
   * (`usePersistentState`): a release's start open, a project's folded.
   */
  folds: { storageKey: string; openByDefault: boolean };
  /** Whether there are any before the filters: else `empty` shows. */
  hasEpics: boolean;
  roadmap: ProjectRoadmap | null;
  /** Every issue the burn-up counts, before the filters. */
  issues: readonly EpicChild[] | undefined;
  /** The page's list, for View › Burn-up Line's changelogs. */
  historyList: IssueListView;
  /** The burn-up's target day (a release's date). */
  target?: string;
  now: number;
  /** What shows while there are no epics at all. */
  empty: ReactNode;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** The page's list props, but for its rows. */
  list: Omit<
    ComponentProps<typeof IssueListContainer>,
    'groups' | 'renderIssue'
  >;
  /** What the filter bar lets through. */
  shown: TimelineFilters;
}) {
  const { filters, context, people, lineStatus } = shown;
  const { weekStartsOn } = useCalendarPrefs();
  // View › Burn-up Line: issues that reached a status, from their changelogs.
  const line = useStatusLine(historyList, lineStatus);
  const burnup = useMemo(
    () =>
      issues &&
      epicTimeline(filterIssues(issues, filters, now, context), {
        now,
        target,
        weekStartsOn,
        line,
      }),
    [issues, filters, now, context, target, weekStartsOn, line],
  );
  const epics = useMemo(
    () => new Map((kept ?? []).map((entry) => [entry.epic.key, entry])),
    [kept],
  );
  // The issues under an epic (a step further in than one in No epic).
  const underEpic = useMemo(
    () =>
      new Set(
        [...epics.values()].flatMap((entry) =>
          entry.synced ? entry.children.map((child) => child.key) : [],
        ),
      ),
    [epics],
  );
  const groups = useMemo(
    () =>
      roadmap
        ? [
            ...roadmapGroups(
              [...epics.values()].map((entry) => entry.epic),
              roadmap,
            ).map((group) => ({
              ...group,
              issues: group.issues.map((epic) => {
                const entry = epics.get(epic.key);
                return {
                  ...toViewItem(epic, now),
                  ...(entry?.synced && entry.children.length > 0
                    ? {
                        children: entry.children.map((child) =>
                          toViewItem(child, now),
                        ),
                      }
                    : {}),
                };
              }),
            })),
            ...(loose.length > 0
              ? [
                  {
                    id: 'roadmap:none',
                    title: 'No epic',
                    marker: { kind: 'dot' as const, tone: 'muted' as const },
                    issues: loose.map((issue) => toViewItem(issue, now)),
                  },
                ]
              : []),
          ]
        : [],
    [epics, loose, roadmap, now],
  );

  // Which epics show their issues: those not flipped from the default.
  const [flipped, setFlipped] = usePersistentState<string[]>(
    folds.storageKey,
    [],
  );
  const expandedIssues = useMemo(
    () =>
      [...epics.keys()].filter(
        (key) => folds.openByDefault !== flipped.includes(key),
      ),
    [epics, flipped, folds.openByDefault],
  );
  const onExpandedIssuesChange = (next: string[]) => {
    const open = new Set(next);
    setFlipped((previous) => [
      // Epics not on the page now keep their choice.
      ...previous.filter((key) => !epics.has(key)),
      ...[...epics.keys()].filter(
        (key) => open.has(key) !== folds.openByDefault,
      ),
    ]);
  };

  // The Gantt's zoom and sideways scroll, as an epic's Timeline.
  const [gantt, setGantt] = useState<HTMLDivElement | null>(null);
  useTimelineViewport(gantt, roadmap?.weeks.length ?? 0, roadmap?.today);

  if (!roadmap || !burnup) return null;
  const nothing = epics.size === 0 && loose.length === 0;
  if (nothing && hasEpics) {
    return (
      <MessagePresenter
        testId="roadmap-filtered"
        title="No epics match these filters"
        detail="The Roadmap shows the epics holding issues the filters let through. Change a filter, or clear them."
        tone="quiet"
      />
    );
  }
  if (nothing) return <>{empty}</>;
  return (
    <EpicTimelineLayout
      ganttRef={setGantt}
      chart={
        burnup.scopeNow > 0 && (
          <EpicBurnupPresenter
            {...epicBurnupView(burnup, {
              whose: paceOf(people.chosen, people.me),
              now,
              words: { scope: 'Created', done: 'Resolved' },
            })}
          />
        )
      }
      head={
        <TimelineHeadPresenter
          label="Epic"
          weeks={roadmap.weeks.map((week) =>
            formatDayMonth(dayStart(week.day)),
          )}
        />
      }
      rows={
        <IssueListContainer
          {...list}
          groups={groups}
          expandedIssues={expandedIssues}
          onExpandedIssuesChange={onExpandedIssuesChange}
          renderIssue={(item, state) => {
            const entry = epics.get(item.issueKey);
            // An issue: its own bar, under its epic or in No epic.
            if (!entry) {
              return (
                <TimelineRowPresenter
                  issueKey={item.issueKey}
                  type={item.type}
                  title={item.title}
                  keyLink={linkFor(item.issueKey)}
                  weeks={roadmap.weeks.length}
                  today={roadmap.today}
                  bar={roadmap.bars[item.issueKey]}
                  nest={
                    underEpic.has(item.issueKey)
                      ? 'child'
                      : epics.size > 0
                        ? 'leaf'
                        : undefined
                  }
                  selected={state.selected}
                  focused={state.focused}
                />
              );
            }
            const row = roadmap.rows[item.issueKey];
            const progress =
              entry && epicProgressView(epicProgress(entry.children));
            return (
              <TimelineRowPresenter
                issueKey={item.issueKey}
                type={item.type}
                title={item.title}
                keyLink={linkFor(item.issueKey)}
                weeks={roadmap.weeks.length}
                today={roadmap.today}
                lead={entry?.epic.assignee}
                loading={!row}
                bar={
                  row && {
                    from: row.from,
                    to: row.to,
                    tone: row.group === 'done' ? 'ok' : 'muted',
                    done: row.total > 0 ? row.done / row.total : 0,
                    outline: row.group === 'notStarted',
                    hatched: row.fromIssues,
                    title: roadmapTip(row, now),
                  }
                }
                progress={
                  row && progress
                    ? {
                        segments: progress.segments,
                        label: progress.label,
                        count: `${row.done}/${row.total}`,
                      }
                    : undefined
                }
                pace={
                  row?.pace && {
                    from: roadmap.today,
                    to: row.pace.to,
                    target: row.target?.x,
                    late: row.group === 'atRisk',
                  }
                }
                fold={
                  state.hasChildren
                    ? { expanded: state.expanded, onToggle: state.toggle }
                    : undefined
                }
                nest={state.hasChildren ? undefined : 'leaf'}
                selected={state.selected}
                focused={state.focused}
              />
            );
          }}
        />
      }
    />
  );
}

const NONE: readonly EpicChild[] = [];
