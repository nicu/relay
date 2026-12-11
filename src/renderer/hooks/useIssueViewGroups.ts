import { useMemo } from 'react';
import type { Issue } from '../../shared/data/models';
import { splitDrafts } from '../../shared/epic-page';
import { epicPeople } from '../../shared/epic-people';
import { PEOPLE_GROUPINGS, SHARED_GROUPINGS } from '../../shared/issue-display';

/** What a view of anyone's issues offers: the shared groupings and Assignee. */
const WITH_PEOPLE = [...SHARED_GROUPINGS, ...PEOPLE_GROUPINGS];
import { filterIssues } from '../../shared/issue-filters';
import { withReleaseDates } from '../../shared/release-lanes';
import { groupIssues, statusColumns } from '../../shared/workflow';
import { useFilterContext } from '../data/useFilterContext';
import { useIssueList } from '../data/useIssueList';
import type { IssuesViewMode } from '../view-models/epicPage';
import {
  draftsGroup,
  releaseGroupOpen,
  toViewItem,
  type IssueViewGroup,
} from '../view-models/issueRow';
import type { IssuesViewProps } from '../view-models/issuesView';
import { runCommand, useCommandOffered } from './useCommands';
import type { MenuEntry } from './useContextMenu';
import { useIssueDisplay } from './useIssueDisplay';
import { useIssueFilters } from './useIssueFilters';
import { usePeopleFilter } from './usePeopleFilter';
import { useReleaseCalendar } from './useReleaseCalendar';
import { useReleaseSchedule } from './useReleaseSchedule';
import { useStore } from './useStore';

const openRelease = (name: string) =>
  void runCommand('releases.open', { name });

/**
 * A view of issues' pipeline, from its read to its groups: drafts first
 * (every draft, or the view's own), then the read and what its filters
 * reach beyond it, as the view's options order them; what the filter bar
 * (fields, then people) lets through; and its groups, by the view's
 * grouping (its own, or by status in its columns, by project, by release),
 * pinned groups first in the list, a board's columns as View › Columns
 * leaves them. The View menu's options are the view's (`useIssueDisplay`,
 * `extra` its own rows).
 */
export function useIssueViewGroups(
  props: Pick<
    IssuesViewProps,
    | 'viewId'
    | 'withDrafts'
    | 'ownDrafts'
    | 'keep'
    | 'byProject'
    | 'withPeople'
    | 'groupings'
    | 'projectKey'
    | 'pinned'
    | 'defaultGrouping'
    | 'lanes'
    | 'more'
    | 'suggestedOf'
    | 'burnupLine'
    | 'ownGrouping'
    | 'tagOf'
    | 'without'
  > & {
    read: IssuesViewProps['read'];
    mode: IssuesViewMode;
    now: number;
    extra: () => MenuEntry[];
  },
) {
  // A release's Open only while Releases is on (Settings › Features).
  const releasesOn = useCommandOffered('releases.open');
  const { viewId, read, mode, now, ownGrouping, pinned, lanes } = props;
  const { keep, more, tagOf, suggestedOf, projectKey } = props;
  // Every issue shares one epic (an epic's page): rows don't repeat it.
  const sharedEpic = !!props.without?.includes('epic');
  const projects = useStore('jira.projectList');
  // Anyone's issues group by who has them too.
  const shared = props.withPeople ? WITH_PEOPLE : SHARED_GROUPINGS;
  // Every draft, whoever it's for, when the view leads with them.
  const allDrafts = useIssueList('drafts');
  const severalProjects = useMemo(
    () => new Set((read.data ?? []).map((issue) => issue.projectKey)).size > 1,
    [read.data],
  );
  const view = useIssueDisplay(
    viewId,
    props.extra,
    ownGrouping ? [ownGrouping.value, ...shared] : (props.groupings ?? shared),
    // Its board's statuses: its issues' projects', and its own project's.
    () => (projectKey ? [...yours, { projectKey }] : yours),
    (ownGrouping?.preferred !== false ? ownGrouping?.value : undefined) ??
      props.defaultGrouping ??
      (props.byProject && severalProjects ? 'project' : undefined),
    // The Releases page's calendar places issues on their release's day.
    { burnupLine: props.burnupLine, calendarBy: lanes ? 'release' : undefined },
  );
  const { display, sort, emptyStatuses, boardGroups } = view;
  const filters = useIssueFilters(viewId);

  // The list, and what its filters reach beyond it.
  const listed = useMemo(() => {
    const own = read.data ?? [];
    const extra = more?.(filters.filters) ?? [];
    if (extra.length === 0) return own;
    const keys = new Set(own.map((issue) => issue.key));
    return [...own, ...extra.filter((issue) => !keys.has(issue.key))];
  }, [read.data, more, filters.filters]);
  const draftIssues = useMemo(
    () =>
      props.withDrafts
        ? sort(allDrafts.data ?? [])
        : props.ownDrafts
          ? sort(splitDrafts(listed).drafts)
          : [],
    [props.withDrafts, props.ownDrafts, allDrafts.data, listed, sort],
  );
  // Yours apart from drafts, and those the filter bar lets through (drafts
  // always show, in their own group).
  const yours = useMemo(() => {
    const drafted = new Set(draftIssues.map((issue) => issue.key));
    return sort(listed).filter(
      (issue) => !drafted.has(issue.key) && (!keep || keep(issue)),
    );
  }, [listed, draftIssues, sort, keep]);
  const issues = useMemo(
    () => [...draftIssues, ...yours],
    [draftIssues, yours],
  );

  const context = useFilterContext();
  const upcoming = useReleaseSchedule(now);
  const schedule = useMemo(
    () => (lanes ? { ...upcoming, lanes } : upcoming),
    [upcoming, lanes],
  );
  // The Releases page's calendar is of releases: filters of its own.
  const releaseCalendar = useReleaseCalendar(
    mode === 'calendar' ? lanes : undefined,
    upcoming.releases,
    now,
  );
  const keepReleases = releaseCalendar?.keep;
  const rest = useMemo(
    () =>
      keepReleases?.(yours) ??
      filterIssues(yours, filters.filters, now, context),
    [yours, keepReleases, filters.filters, now, context],
  );
  // Whose issues show, where they're anyone's (a project's page).
  const people = usePeopleFilter(
    viewId,
    !!props.withPeople && !releaseCalendar,
  );
  const everyone = useMemo(() => epicPeople(yours), [yours]);

  // On the board, every status of the issues' projects (Empty Status
  // Columns, those checked), so a card can be dragged to any of them.
  const columns = useMemo(
    () =>
      statusColumns(
        display.grouping,
        rest,
        mode === 'board'
          ? emptyStatuses(projectKey ? [...yours, { projectKey }] : yours)
          : [],
      ),
    [display.grouping, rest, mode, yours, projectKey, emptyStatuses],
  );
  const groups = useMemo<IssueViewGroup[]>(() => {
    // Pinned apart in the list; the board keeps every card in its column,
    // and a grouping that says the same (a release's Readiness) none.
    const ownShown = !!ownGrouping && display.grouping === ownGrouping.value;
    const pin =
      pinned && mode === 'list' && !(ownShown && ownGrouping?.unpins)
        ? pinned
        : undefined;
    const held = pin ? rest.filter((issue) => pin.holds(issue, now)) : [];
    const others = pin ? rest.filter((issue) => !pin.holds(issue, now)) : rest;
    // A row as every list draws it, its pill where the view gives one.
    const row = (issue: Issue) => {
      const view = toViewItem(issue, now);
      return sharedEpic ? { ...view, epic: undefined } : view;
    };
    const item = (issue: Issue) => {
      const tag = tagOf?.(issue);
      const suggested = suggestedOf?.(issue);
      return {
        ...row(issue),
        ...(tag ? { tag } : {}),
        ...(suggested ? { suggested } : {}),
      };
    };
    const byGrouping =
      ownShown && ownGrouping
        ? ownGrouping.groups(others)
        : groupIssues(
            others,
            display.grouping,
            columns,
            projects ?? [],
            schedule,
          );
    // A board leaves out the columns unchecked under View › Columns; a list
    // the groups with nothing in them (Standup's Blockers, My work's Up
    // next), which a board keeps as columns.
    const grouped =
      mode === 'board'
        ? boardGroups(byGrouping, columns)
        : byGrouping.filter((group) => group.issues.length > 0);
    return [
      ...draftsGroup(draftIssues.map(row)),
      ...(pin ? pin.group(held, now) : []),
      ...grouped.map((group) => ({
        ...group,
        issues: group.issues.map(item),
        ...releaseGroupOpen(group, releasesOn ? openRelease : undefined),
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
    mode,
    ownGrouping,
    tagOf,
    suggestedOf,
    boardGroups,
    schedule,
    sharedEpic,
    releasesOn,
  ]);

  // What a calendar and a Timeline draw: drafts and what the filters let
  // through, each with its release's day, for Calendar By Release.
  const shown = useMemo(
    () => withReleaseDates([...draftIssues, ...rest], lanes, upcoming.releases),
    [draftIssues, rest, lanes, upcoming.releases],
  );

  return {
    view,
    filters,
    filterContext: context,
    people,
    /** Everyone with an issue here, for the people filter. */
    everyone,
    projects,
    releaseCalendar,
    /** Its drafts, first in their own group. */
    draftIssues,
    /** All it holds, drafts first: the bar's total and the header's count. */
    issues,
    /** All but drafts, before the filters: what the filter bar offers. */
    yours,
    /** Those of `yours` the filters let through. */
    rest,
    /** Drafts and what the filters let through, for a calendar and a Timeline. */
    shown,
    columns,
    groups,
  };
}
