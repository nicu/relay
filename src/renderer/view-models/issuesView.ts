import type { ComponentProps, ReactNode, Ref } from 'react';
import type { CommandId, CommandParams } from '../../shared/commands';
import type { Issue } from '../../shared/data/models';
import type { IssueGrouping } from '../../shared/issue-display';
import type {
  FilterContext,
  FilterField,
  IssueFilters,
} from '../../shared/issue-filters';
import type { PaletteSelection } from '../../shared/palette';
import type { ReleaseLane } from '../../shared/release-lanes';
import type { IssueGroup } from '../../shared/workflow';
import type { IssueListContainer } from '../containers/IssueListContainer';
import type { ReadResult } from '../data/useDataQuery';
import type { MenuEntry } from '../hooks/useContextMenu';
import type { CalendarStepperProps } from '../presenters/CalendarStepperPresenter';
import type { MessagePresenter } from '../presenters/MessagePresenter';
import type { IssueRowTag, IssueViewGroup } from './issueRow';
import type { IssuesViewMode } from './epicPage';
import type { IconName, SegmentedOption } from '../primitives';

/**
 * A view of issues (My work, Triage, a project's, a release's or an epic's
 * page, the Releases page, Standup), as a grouped list, a board, a Timeline
 * or a calendar: what it shows and what it brings of its own.
 */
export interface IssuesViewProps {
  /**
   * Which view this is (`my-work`, `project:PAY`, `epic:PAY-12`): its
   * display options, filters and issue cursor are this view's.
   */
  viewId: string;
  title: string;
  /** The issues it shows, as read. */
  read: ReadResult<Issue[]>;
  /** Drafts first, in their own group (My work): every draft, whoever's. */
  withDrafts?: boolean;
  /**
   * Its own drafts, those its read holds (an epic's), first in their own
   * group whatever the filters, as `withDrafts`' are.
   */
  ownDrafts?: boolean;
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
  /** Filter fields its bar leaves out (an epic's page: Epic, which its rows leave out too). */
  without?: readonly FilterField[];
  /**
   * Filter fields whose pill always shows, `Release: any` until one is
   * picked, a click opening that field's values (a project's and an epic's
   * Release, a release's Project).
   */
  pinnedFilters?: readonly FilterField[];
  /** The groupings View offers (an epic's: no Epic or Parent); default all shared. */
  groupings?: readonly IssueGrouping[];
  /** A project whose statuses its board has too, issues or not (an epic's own). */
  projectKey?: string;
  /** Where its layout choice and folded groups are kept (per page: `relay.project:PAY`). */
  storageKey: string;
  loading: string;
  /** Shown when the list is empty. */
  empty: { title: string; detail: string };
  /**
   * A head over the issues (a project's, a release's or an epic's page):
   * its title, labels and progress scroll away, the filter bar sticks.
   */
  head?: { head: ReactNode; labels?: ReactNode; progress?: ReactNode };
  /**
   * The page's own header in place of the view's (an epic's: the issue
   * page's breadcrumb), given New issue.
   */
  header?: (controls: IssueViewControls) => ReactNode;
  /**
   * Its Timeline, drawn from the list's props and what the filter bar lets
   * through: its own rows (a project's Roadmap), or the list's (My work's,
   * Standup's, an epic's).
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
  /** A note on a calendar day's header, by day (an epic's target). */
  dayNotes?: Readonly<Record<string, string>>;
  /** What New issue presets (a project's page: its project). */
  newIssue?: CommandParams<'issues.create'>;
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
  /** What ⌘K's commands apply to while nothing is selected (an epic's page: the epic). */
  pagePalette?: PaletteSelection | null;
  /**
   * Its Timeline has a burn-up (a project's Roadmap): View offers Burn-up
   * Line, given to `timeline` as `shown.lineStatus`.
   */
  burnupLine?: boolean;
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
    /**
     * Its groups already say what the pinned ones would (a release's
     * Readiness its Still open): while it's shown, nothing is pinned.
     */
    unpins?: boolean;
    /** Its groups, each with a quiet line at its header's end if it has one. */
    groups: (issues: Issue[]) => (IssueGroup<Issue> & { detail?: string })[];
  };
  /** A pill on an issue's row and card (a standup's `Worked on`). */
  tagOf?: (issue: Issue) => IssueRowTag | undefined;
  /** Over the issues: a notice about them (My work's before a day off). */
  notice?: ReactNode;
  /** Its header's views switch (My work's `My work | Standup`). */
  views?: HeaderViews;
  /**
   * The page's own tools beside View, each a command run by id on the
   * page's selection (a release's Move to next release).
   */
  tools?: readonly IssueViewTool[];
}

/**
 * A button in the list's bar: its command (for its shortcut and test id)
 * and how it runs it, on the page's selection.
 */
export interface IssueViewTool {
  command: CommandId;
  run: () => void;
  icon: IconName;
  label: string;
}

/** The list's props a Timeline's rows take: everything but what they show. */
export type TimelineListProps = Omit<
  ComponentProps<typeof IssueListContainer>,
  'groups' | 'renderIssue'
>;

/** The list's rows, for a Timeline that draws them (My work's, an epic's). */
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

const VIEW_MODES: SegmentedOption<IssuesViewMode>[] = [
  { value: 'list', icon: 'list', label: 'List' },
  { value: 'board', icon: 'board', label: 'Board' },
  { value: 'timeline', icon: 'timeline', label: 'Timeline' },
  { value: 'calendar', icon: 'calendar', label: 'Calendar' },
];

/**
 * The layouts a view's switch offers: List and Board always, Timeline (an
 * epic's issues) and Calendar (My work, a project's or an epic's) where
 * the view has them.
 */
export const viewModeOptions = (offers: {
  timeline?: boolean;
  calendar?: boolean;
}) =>
  VIEW_MODES.filter(
    (option) =>
      (option.value !== 'timeline' || offers.timeline) &&
      (option.value !== 'calendar' || offers.calendar),
  );

/**
 * The layout a view shows of the one kept: a Timeline kept from a page that
 * had one, on one that hasn't; a Bugs view kept from before it was removed;
 * a Calendar kept from before it was hidden (`CALENDAR_LAYOUT_SHOWN`): the
 * list.
 */
export function shownViewMode(
  mode: IssuesViewMode,
  offers: { timeline: boolean; calendar: boolean },
): IssuesViewMode {
  return (mode === 'timeline' && !offers.timeline) ||
    (mode as string) === 'bugs' ||
    (mode === 'calendar' && !offers.calendar)
    ? 'list'
    : mode;
}

type MessageProps = ComponentProps<typeof MessagePresenter>;

/** What a view of issues draws in its body. */
export type IssuesViewBody =
  /** Still reading: the loader once it's due (`useLoaderVisible`), else nothing. */
  | { kind: 'wait'; loader: boolean }
  /** Why there's nothing to show. */
  | { kind: 'message'; message: MessageProps }
  | { kind: 'timeline' }
  /** The calendar's week or month grid. */
  | { kind: 'calendar' }
  | { kind: 'board' }
  /** `day`: a calendar's day on its own, its issues as rows. */
  | { kind: 'list'; day: boolean };

/**
 * The body a view of issues draws, from what it has: the loader, the read's
 * error, its Timeline, why nothing shows (no issues, none through the
 * filters, an empty calendar day, a calendar with nothing dated), or its
 * calendar, board or list.
 */
export function issuesViewBody({
  phase,
  read,
  mode,
  timeline,
  releaseCalendar,
  total,
  shown,
  empty,
  calendar,
}: {
  /** `useLoaderVisible`'s phase of the read. */
  phase: 'blank' | 'loader' | 'content';
  read: {
    status: 'loading' | 'ready' | 'error';
    error?: string;
    data?: unknown;
  };
  /** The layout shown (`shownViewMode`). */
  mode: IssuesViewMode;
  /** The view has a Timeline. */
  timeline: boolean;
  /** A calendar of releases (the Releases page's): it has them to show whatever its issues. */
  releaseCalendar: boolean;
  /** Its issues, drafts too. */
  total: number;
  /** Those the filters let through, drafts too. */
  shown: number;
  empty: { title: string; detail: string };
  calendar: {
    /** A week or month grid, not a day. */
    grid: boolean;
    /** A day on its own shows nothing: no issue on it, no release that day. */
    dayEmpty: boolean;
    /** Its period's title (`Mon 24 Nov`). */
    title: string;
    /** Nothing on the grid is dated: what it says instead. */
    undated: MessageProps | null;
  };
}): IssuesViewBody {
  if (phase !== 'content') return { kind: 'wait', loader: phase === 'loader' };
  if (read.status === 'error' && !read.data) {
    return {
      kind: 'message',
      message: {
        title: 'Couldn’t load issues',
        detail: read.error,
        tone: 'error',
      },
    };
  }
  if (mode === 'timeline' && timeline) return { kind: 'timeline' };
  if (!releaseCalendar && total > 0 && shown === 0) {
    return {
      kind: 'message',
      message: {
        title: 'No issues match these filters',
        detail: 'Change a filter, or clear them.',
        tone: 'quiet',
      },
    };
  }
  if (!releaseCalendar && total === 0) {
    return {
      kind: 'message',
      message: {
        title: empty.title,
        detail: read.error ?? empty.detail,
        tone: read.error ? 'error' : 'quiet',
      },
    };
  }
  const day = mode === 'calendar' && !calendar.grid;
  if (day && calendar.dayEmpty) {
    return {
      kind: 'message',
      message: {
        testId: 'calendar-day-empty',
        title: `Nothing on ${calendar.title}`,
        detail: `No release ships that day and no issue is placed on it. Step to another day, or show the week or month, under ${calendar.title}.`,
        tone: 'quiet',
      },
    };
  }
  if (mode === 'calendar' && calendar.grid) {
    if (!releaseCalendar && calendar.undated) {
      return {
        kind: 'message',
        message: { ...calendar.undated, tone: 'quiet' },
      };
    }
    return { kind: 'calendar' };
  }
  if (mode === 'board') return { kind: 'board' };
  return { kind: 'list', day };
}

/** A button that opens its menu under it (`useMenuButton`). */
export interface MenuButtonControl {
  open: boolean;
  buttonRef?: Ref<HTMLButtonElement>;
  onToggle: () => void;
}
/**
 * An issue list's controls, each drawn when given: New issue, View (its
 * grouping, ordering and direction, what rows show), layout.
 */
export interface IssueViewControls {
  /** Customize toolbar: the controls kept in its ⋯ (docs/toolbars.md). */
  hidden?: readonly string[];
  /** Configure toolbar…: the checklist of the controls its bar draws. */
  onCustomize?: (items: string[]) => void;
  /** New issue (⌘N); none where there's no project to create in. */
  onNewIssue?: () => void;
  newIssueShortcut?: string;
  display?: MenuButtonControl;
  layout?: {
    mode: IssuesViewMode;
    onChange: (mode: IssuesViewMode) => void;
    /** The layouts it offers (`viewModeOptions`). */
    options: SegmentedOption<IssuesViewMode>[];
  };
  /**
   * The Calendar's period, while it shows (`November 2026`): a menu to
   * step it (today, previous, next) and pick its range (day, week, month).
   */
  calendar?: MenuButtonControl & { title: string };
  /** The page's tools (`IssuesViewProps.tools`), before View. */
  tools?: readonly {
    /** Its test id and key: the command's (`commandTestId`). */
    id: string;
    icon: IconName;
    label: string;
    shortcut?: string;
    onClick: () => void;
  }[];
}

/** A header's views switch (`My work | Standup`), right-most; `testId` the same wherever it's drawn. */
export interface HeaderViews {
  options: SegmentedOption<string>[];
  value: string;
  onChange: (view: string) => void;
  testId?: string;
}
