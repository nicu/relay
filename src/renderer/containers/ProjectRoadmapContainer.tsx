import { useMemo, useState, type ComponentProps } from 'react';
import { dayStart } from '../../shared/calendar';
import { epicProgress } from '../../shared/epic';
import { paceOf } from '../../shared/epic-page';
import { epicTimeline } from '../../shared/epic-timeline';
import { formatDayMonth } from '../../shared/format';
import { filterIssues } from '../../shared/issue-filters';
import { roadmapGroups, roadmapTip } from '../../shared/project-roadmap';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { runCommand } from '../hooks/useCommands';
import { useProjectRoadmap } from '../hooks/useProjectRoadmap';
import { useStatusLine } from '../hooks/useStatusLine';
import { projectList } from '../../shared/data/queries';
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
import type { TimelineFilters } from './IssuesPageContainer';

/**
 * A project's Roadmap: its burn-up (created against resolved) over a row
 * per epic on the epic Timeline's weeks, grouped by how each is doing. The
 * rows are the list's, so selection, keys and menus are the page's. Both
 * show what the page's filters let through: the burn-up their issues, the
 * rows the epics holding any, each from those (`filterRoadmapEpics`).
 * View › Burn-up Line adds the issues that reached a status, as an epic's.
 */
export function ProjectRoadmapContainer({
  projectKey,
  name,
  linkFor,
  list,
  shown,
}: {
  projectKey: string;
  /** The project's name, for its empty note. */
  name: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** The page's list props, but for its rows. */
  list: Omit<
    ComponentProps<typeof IssueListContainer>,
    'groups' | 'renderIssue'
  >;
  /** What the filter bar lets through. */
  shown: TimelineFilters;
}) {
  const { filters, workedOn, people, lineStatus } = shown;
  const {
    page,
    epics: kept,
    roadmap,
    now,
  } = useProjectRoadmap(projectKey, { filters, workedOn });
  const { weekStartsOn } = useCalendarPrefs();
  // View › Burn-up Line: issues that reached a status, from their changelogs.
  const line = useStatusLine(projectList(projectKey), lineStatus);
  const data = page.data;
  const burnup = useMemo(
    () =>
      data &&
      epicTimeline(filterIssues(data.issues, filters, now, workedOn), {
        now,
        weekStartsOn,
        line,
      }),
    [data, filters, now, workedOn, weekStartsOn, line],
  );
  const epics = useMemo(
    () => new Map((kept ?? []).map((entry) => [entry.epic.key, entry])),
    [kept],
  );
  const groups = useMemo(
    () =>
      roadmap
        ? roadmapGroups(
            [...epics.values()].map((entry) => entry.epic),
            roadmap,
          ).map((group) => ({
            ...group,
            issues: group.issues.map((epic) => toViewItem(epic, now)),
          }))
        : [],
    [epics, roadmap, now],
  );
  // The Gantt's zoom and sideways scroll, as an epic's Timeline.
  const [gantt, setGantt] = useState<HTMLDivElement | null>(null);
  useTimelineViewport(gantt, roadmap?.weeks.length ?? 0, roadmap?.today);

  if (!roadmap || !burnup) return null;
  if (epics.size === 0 && (data?.epics.length ?? 0) > 0) {
    return (
      <MessagePresenter
        testId="roadmap-filtered"
        title="No epics match these filters"
        detail="The Roadmap shows the epics holding issues the filters let through. Change a filter, or clear them."
        tone="quiet"
      />
    );
  }
  if (epics.size === 0) {
    return (
      <MessagePresenter
        testId="roadmap-empty"
        title={`No epics in ${name} yet`}
        detail="The Roadmap has a row per epic, on the epic Timeline's weeks. An epic made here or in Jira shows up after the next sync; the project's issues are in the list and the board."
        tone="quiet"
        action={{
          label: 'New epic',
          onClick: () =>
            void runCommand('issue.create', { projectKey, type: 'epic' }),
        }}
      />
    );
  }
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
          renderIssue={(item, state) => {
            const entry = epics.get(item.issueKey);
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
