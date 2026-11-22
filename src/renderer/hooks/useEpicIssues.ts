import { useMemo } from 'react';
import type { EpicChild } from '../../shared/data/queries';
import { shownEpicIssues, splitDrafts } from '../../shared/epic-page';
import { epicPeople } from '../../shared/epic-people';
import { statusColumns } from '../../shared/workflow';
import { useFilterContext } from '../data/useFilterContext';
import { useReleaseSchedule } from './useReleaseSchedule';
import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import { epicGroups } from '../view-models/epicPage';
import { usePeopleFilter } from './usePeopleFilter';
import { useIssueDisplay } from './useIssueDisplay';
import { useIssueFilters } from './useIssueFilters';

/**
 * An epic's issues: all of them (the counts), those the filter bar lets
 * through (its people, then its fields) in the view's order, and their
 * groups. Display options are those of the view `epic`, shared by every
 * epic.
 */
export function useEpicIssues({
  issueKey,
  projectKey,
  children: stored,
  mode,
  now,
}: {
  issueKey: string;
  /** The epic's own project. */
  projectKey: string;
  children: EpicChild[] | undefined;
  mode: IssuesViewMode;
  now: number;
}) {
  const all = useMemo(() => stored ?? [], [stored]);
  // No Epic or Parent grouping: every issue here shares both.
  // Its board's statuses: those of its issues' projects and its own.
  const view = useIssueDisplay(
    'epic',
    undefined,
    ['status', 'statusGroup', 'none'],
    () => [...all, { projectKey }],
    undefined,
    { burnupLine: true },
  );
  const { display, sort, emptyStatuses, boardGroups } = view;
  const people = usePeopleFilter(`epic:${issueKey}`);
  const filters = useIssueFilters(`epic:${issueKey}`);
  const everyone = useMemo(() => epicPeople(all), [all]);
  const context = useFilterContext();
  const schedule = useReleaseSchedule(now);
  const theirs = useMemo(
    () => shownEpicIssues(all, filters.filters, now, context),
    [all, filters.filters, now, context],
  );
  const children = useMemo(() => sort(theirs), [theirs, sort]);
  const { rest } = useMemo(() => splitDrafts(children), [children]);
  // On the board, every status of the epic's projects (Empty Status
  // Columns, those checked), so a card can be dragged to any of them.
  const columns = useMemo(
    () =>
      statusColumns(
        display.grouping,
        rest,
        mode === 'board' ? emptyStatuses([...all, { projectKey }]) : [],
      ),
    [display.grouping, rest, mode, all, projectKey, emptyStatuses],
  );
  // A board leaves out the columns unchecked under View › Columns.
  const groups = useMemo(() => {
    const grouped = epicGroups(
      children,
      display.grouping,
      columns,
      now,
      schedule,
    );
    return mode === 'board' ? boardGroups(grouped, columns) : grouped;
  }, [children, columns, display.grouping, now, mode, boardGroups, schedule]);
  return {
    epicKey: issueKey,
    all,
    /** Those the filters let through, drafts always. */
    theirs,
    /** The same, in the view's order. */
    children,
    columns,
    groups,
    view,
    people,
    filters,
    everyone,
  };
}

export type EpicIssues = ReturnType<typeof useEpicIssues>;
