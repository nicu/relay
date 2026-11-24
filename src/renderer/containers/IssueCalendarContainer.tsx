import { useMemo, useRef, type KeyboardEvent, type MouseEvent } from 'react';
import {
  addDays,
  dayOffName,
  monthWeeksOn,
  parseIsoDate,
  startOfWeekOn,
} from '../../shared/calendar';
import type { Issue } from '../../shared/data/models';
import type { ReleaseMark } from '../../shared/release-lanes';
import {
  foldDay,
  issuesByDay,
  type CalendarBy,
} from '../../shared/issue-calendar';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useCalendarDrag } from '../hooks/useCalendarDrag';
import { useElementHeight } from '../hooks/useElementHeight';
import { useIssueCalendarNavigation } from '../hooks/useIssueCalendarNavigation';
import { useTokenPx } from '../hooks/useTokenPx';
import {
  MonthCalendarLayout,
  type MonthChipSlot,
  type MonthDaySlot,
} from '../layouts/MonthCalendarLayout';
import { DayHeaderPresenter } from '../presenters/DayHeaderPresenter';
import { MoreLinkPresenter } from '../presenters/MoreLinkPresenter';
import { ReleaseChipPresenter } from '../presenters/ReleaseChipPresenter';
import { WorklogBlockPresenter } from '../presenters/WorklogBlockPresenter';
import type { IssueViewItem } from '../view-models/issueRow';

const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dayMonth = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

interface IssueCalendarContainerProps {
  /** The view's issues, in its order; those with a due date show. */
  issues: readonly Issue[];
  /** Each issue as its row draws it, by key: its type, title and epic. */
  items: ReadonlyMap<string, IssueViewItem>;
  range: 'week' | 'month';
  /** Which of their dates places the issues (`IssueDisplay.calendarBy`). */
  by: CalendarBy;
  /** The keyboard's day; its week or month shows. */
  date: string;
  onDateChange: (date: string) => void;
  /** The calendar feed's events (days out of office) on their days. */
  events: boolean;
  today: string;
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  onActivate: (keys: string[]) => void;
  onIssueMenu?: (key: string, at: { x: number; y: number } | undefined) => void;
  /**
   * The view's keys (`useIssueListKeys`), before the calendar's own, with
   * the issue under the cursor; true when handled.
   */
  onKeyDown?: (event: KeyboardEvent, focused: string | undefined) => boolean;
  /** A day on its own, as a list (its header, its "+N"). */
  onOpenDay: (date: string) => void;
  /** What else falls on a day, in its header, by day (an epic's target). */
  dayNotes?: Readonly<Record<string, string>>;
  /**
   * The releases shipping on a day, by day (the Releases page's): a chip
   * each above the day's issues; a click opens the release.
   */
  dayReleases?: Readonly<Record<string, readonly ReleaseMark[]>>;
  onOpenRelease?: (name: string) => void;
}

/**
 * An issue view as a calendar: the Timesheet's month grid (a week is one
 * row of it), each issue a chip on its due date, or on each day from its
 * start date to it. A full day folds into "+N", which opens the day. ← → ↑ ↓
 * move the day under the cursor (↑ ↓ through a day's chips first), ↵ opens
 * its issue, ⌥← ⌥→ move its due date; a chip dragged to another day moves
 * its due date as far.
 */
export function IssueCalendarContainer({
  issues,
  items,
  range,
  by,
  date,
  onDateChange,
  events,
  today,
  selection,
  onSelectionChange,
  onActivate,
  onIssueMenu,
  onKeyDown: onViewKeyDown,
  onOpenDay,
  dayNotes,
  dayReleases,
  onOpenRelease,
}: IssueCalendarContainerProps) {
  const chipPx = useTokenPx('--month-chip-h');
  const gapPx = useTokenPx('--month-chip-gap');
  const headerPx = useTokenPx('--month-cell-header-h');
  const insetPx = useTokenPx('--block-inset');
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const rowsHeight = useElementHeight(rowsRef);

  const { weekStartsOn, daysOff, workingDays } = useCalendarPrefs();
  const weeks = useMemo(
    () =>
      range === 'month'
        ? monthWeeksOn(date, weekStartsOn)
        : [startOfWeekOn(date, weekStartsOn)],
    [range, date, weekStartsOn],
  );
  const days = useMemo(
    () =>
      weeks.flatMap((week) =>
        Array.from({ length: 7 }, (_, index) => addDays(week, index)),
      ),
    [weeks],
  );
  const month = parseIsoDate(date).getMonth();
  const rowHeight = rowsHeight / Math.max(1, weeks.length);
  // The chips that fit under a day's header, one at least (before it's
  // measured, one).
  const fit = Math.floor(
    (rowHeight - headerPx - insetPx + gapPx) / (chipPx + gapPx),
  );
  const capacity = Number.isFinite(fit) ? Math.max(1, fit) : 1;

  const drag = useCalendarDrag(issues, by);
  const { datesOf } = drag;
  const byDay = useMemo(
    () => issuesByDay(issues.map(datesOf), days, by),
    [issues, datesOf, days, by],
  );
  // A day's releases come first; its issues have the room left.
  const roomOn = (day: string) =>
    Math.max(1, capacity - (dayReleases?.[day]?.length ?? 0));
  const shownOn = (day: string) =>
    foldDay(byDay.get(day) ?? [], roomOn(day)).shown;

  const nav = useIssueCalendarNavigation({
    date,
    onDateChange,
    shownOn,
    selection,
    onSelectionChange,
    onActivate,
    onIssueMenu,
    onViewKeyDown,
    // ⌥← ⌥→ move a due date: only while due dates place the issues.
    moveKeys: by === 'due',
  });
  const { active, focused, elementId } = nav;

  const slots: MonthDaySlot[] = days.map((day) => {
    const when = parseIsoDate(day);
    const all = byDay.get(day) ?? [];
    const { shown, more } = foldDay(all, roomOn(day));
    const releases = (dayReleases?.[day] ?? []).map(
      (release): MonthChipSlot => ({
        key: `release:${release.key}@${day}`,
        id: `release-${release.key}-${day}`,
        label: release.title,
        selected: false,
        onMouseDown: (event: MouseEvent) => {
          event.stopPropagation();
          onOpenRelease?.(release.name);
        },
        content: (
          <ReleaseChipPresenter
            name={release.name}
            role={release.role}
            late={release.late}
            title={release.title}
          />
        ),
      }),
    );
    const off = events ? dayOffName(day, daysOff) : null;
    return {
      id: day,
      today: day === today,
      outside: range === 'month' && when.getMonth() !== month,
      off: off !== null,
      rest: !workingDays.includes(when.getDay()),
      cursor: active && day === date,
      header: (
        <DayHeaderPresenter
          label={
            when.getDate() === 1
              ? dayMonth.format(when)
              : String(when.getDate())
          }
          total=""
          today={day === today}
          off={off}
          note={dayNotes?.[day]}
          onOpen={() => onOpenDay(day)}
        />
      ),
      chips: [
        ...releases,
        ...shown.map((issue): MonthChipSlot => {
          const item = items.get(issue.key);
          const title = item?.title ?? issue.summary;
          const isCursor = active && day === date && issue.key === focused;
          return {
            key: `${issue.key}@${day}`,
            id: elementId(issue.key, day),
            label: `${issue.key} ${title}`,
            selected: selection.has(issue.key),
            dragging: drag.dragging === issue.key,
            onPointerDown: drag.movable
              ? (event) => drag.onDragStart(issue, event)
              : undefined,
            onMouseDown: (event) => nav.onChipMouseDown(issue.key, day, event),
            onDoubleClick: () => onActivate([issue.key]),
            onContextMenu: (event) => {
              event.preventDefault();
              if (!selection.has(issue.key)) nav.select(issue.key);
              onIssueMenu?.(issue.key, { x: event.clientX, y: event.clientY });
            },
            content: (
              <WorklogBlockPresenter
                issueKey={issue.key}
                type={item?.type}
                title={title}
                epicTone={item?.epic?.tone}
                compact
                selected={selection.has(issue.key)}
                focused={isCursor}
              />
            ),
          };
        }),
      ],
      more:
        more > 0 ? (
          <MoreLinkPresenter count={more} onOpen={() => onOpenDay(day)} />
        ) : undefined,
    };
  });

  const rows = weeks.map((_, row) => slots.slice(row * 7, row * 7 + 7));
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    weekdayName.format(parseIsoDate(addDays(weeks[0], index))),
  );

  return (
    <MonthCalendarLayout
      testId="issue-calendar"
      scrollRef={scrollRef}
      rowsRef={rowsRef}
      label="Issues by due date"
      weekdays={weekdays}
      weeks={rows}
      activeDescendant={
        active && focused ? elementId(focused, date) : undefined
      }
      onKeyDown={nav.onKeyDown}
      onFocus={nav.onFocus}
      onBlur={nav.onBlur}
      onBackgroundMouseDown={() => {
        if (selection.size > 0) onSelectionChange(new Set());
      }}
    />
  );
}
