import { useEffect, useMemo, useRef, type MouseEvent } from 'react';
import {
  dayOffName,
  dayStart,
  formatDuration,
  HOUR_MS,
  parseIsoDate,
  placeDay,
  type Placed,
} from '../../shared/calendar';
import {
  isWorklogDraft,
  type Worklog,
  type WorklogDraft,
} from '../../shared/data/models';
import { formatClock } from '../../shared/format';
import { epicTone } from '../../shared/workflow';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useElementHeight } from '../hooks/useElementHeight';
import { useTokenPx } from '../hooks/useTokenPx';
import { useWorklogGridNavigation } from '../hooks/useWorklogGridNavigation';
import {
  WeekCalendarLayout,
  type CalendarDaySlot,
} from '../layouts/WeekCalendarLayout';
import { DayHeaderPresenter } from '../presenters/DayHeaderPresenter';
import { WorklogBlockPresenter } from '../presenters/WorklogBlockPresenter';
import { issueTypeView } from '../view/issueShape';
import { syncMarkView } from '../view/syncStatus';

export interface CalendarDay {
  date: string;
  label: string;
  today: boolean;
}

/** What the grid places: logged time, and timesheet drafts beside it. */
type Entry = Worklog | WorklogDraft;

interface WeekCalendarContainerProps {
  days: CalendarDay[];
  worklogs: Worklog[];
  /** Timesheet drafts: placed with the worklogs, selected and opened as they are. */
  drafts?: WorklogDraft[];
  /** A draft's menu (right-click, the Menu key, ⇧F10), at a point or under its block. */
  onDraftMenu?: (
    draft: WorklogDraft,
    at: { x: number; y: number } | Element,
  ) => void;
  now: number;
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  /** Enter / double-click, with the selected worklogs and drafts. */
  onActivate: (worklogs: Entry[]) => void;
  /** Set when a day header should open that day. */
  onOpenDay?: (date: string) => void;
  /** Changes when the shown range changes, to reset the scroll position. */
  rangeKey: string;
  /**
   * Ignore start times: each day's worklogs, in start order, follow one
   * another from the start of the work day, one per row.
   */
  stacked?: boolean;
}

interface DayPlan {
  day: CalendarDay;
  placed: Placed<Entry>[];
  /** Logged seconds; drafts don't count. */
  total: number;
}

/**
 * Worklogs on a time grid. Overlaps share the column width; the keyboard
 * walks blocks in time order (↑ ↓), across days (← →), with the same
 * selection rules as every list.
 */
export function WeekCalendarContainer({
  days,
  worklogs,
  drafts = [],
  onDraftMenu,
  now,
  selection,
  onSelectionChange,
  onActivate,
  onOpenDay,
  rangeKey,
  stacked = false,
}: WeekCalendarContainerProps) {
  const hourPx = useTokenPx('--hour-h');
  const minBlock = useTokenPx('--block-min-h');
  const compactBelow = useTokenPx('--block-compact-h');
  const scrollRef = useRef<HTMLDivElement>(null);
  const viewportPx = useElementHeight(scrollRef);
  const headerPx = useTokenPx('--day-header-h');
  // Working hours are always shown; the grid grows to fit worklogs outside
  // them. Stacked worklogs start at the start of the work day.
  const { timeFormat, workFrom, workTo, daysOff, workingDays } =
    useCalendarPrefs();

  // Place each day's worklogs in hours from its midnight.
  const plans = useMemo<DayPlan[]>(
    () =>
      days.map((day) => {
        const { placed } = placeDay<Entry>(day.date, [...worklogs, ...drafts], {
          stacked,
          from: workFrom,
        });
        return {
          day,
          placed,
          total: placed.reduce(
            (sum, p) => sum + (isWorklogDraft(p.item) ? 0 : p.item.seconds),
            0,
          ),
        };
      }),
    [days, worklogs, drafts, stacked, workFrom],
  );

  const all = plans.flatMap((plan) => plan.placed);
  let fromHour = Math.max(
    0,
    Math.floor(Math.min(workFrom, ...all.map((p) => p.start))),
  );
  let toHour = Math.min(
    24,
    Math.ceil(Math.max(workTo, ...all.map((p) => p.end))),
  );
  // A tall window shows more hours rather than empty space under the grid:
  // later ones first, then earlier ones once the day runs out.
  const fits = Math.ceil(Math.max(0, viewportPx - headerPx) / hourPx);
  toHour = Math.min(24, Math.max(toHour, fromHour + fits));
  fromHour = Math.max(0, Math.min(fromHour, toHour - fits));
  const height = (toHour - fromHour) * hourPx;

  // Keyboard order: day by day, then by start time.
  const ordered = useMemo(
    () =>
      plans.flatMap((plan, dayIndex) =>
        [...plan.placed]
          .sort((a, b) => a.start - b.start || a.lane - b.lane)
          .map((placed) => ({
            worklog: placed.item,
            dayIndex,
            start: placed.start,
          })),
      ),
    [plans],
  );
  const grid = useWorklogGridNavigation({
    ordered,
    dayCount: plans.length,
    selection,
    onSelectionChange,
    onActivate,
    pageSize: 5,
    onMenu: (entry, anchor) => {
      if (isWorklogDraft(entry)) onDraftMenu?.(entry, anchor);
    },
    fallbackStart: workFrom,
  });
  const { navigation, keys, focusedKey } = grid;

  // A new range opens at the first worklog, or at the start of the work day.
  const firstStart =
    all.length > 0 ? Math.min(...all.map((p) => p.start)) : workFrom;
  useEffect(() => {
    const element = scrollRef.current;
    if (element)
      element.scrollTop = Math.max(
        0,
        (Math.min(firstStart, workFrom) - fromHour - 0.25) * hourPx,
      );
    // Only when the range (or the first hour shown) changes, not on every
    // data refresh.
  }, [rangeKey, fromHour]);

  const nowHours =
    (now - dayStart(days.find((d) => d.today)?.date ?? '1970-01-01')) / HOUR_MS;

  const slots: CalendarDaySlot[] = plans.map((plan) => {
    const off = dayOffName(plan.day.date, daysOff);
    return {
      id: plan.day.date,
      today: plan.day.today,
      off: off !== null,
      rest: !workingDays.includes(parseIsoDate(plan.day.date).getDay()),
      header: (
        <DayHeaderPresenter
          label={plan.day.label}
          total={plan.total > 0 ? formatDuration(plan.total) : ''}
          today={plan.day.today}
          off={off}
          onOpen={onOpenDay ? () => onOpenDay(plan.day.date) : undefined}
        />
      ),
      // Stacked blocks no longer sit at real times, so "now" means nothing there.
      nowTop:
        !stacked && plan.day.today && nowHours >= fromHour && nowHours <= toHour
          ? (nowHours - fromHour) * hourPx
          : undefined,
      blocks: plan.placed.map((placed) => {
        const worklog = placed.item;
        const blockHeight = Math.max(
          minBlock,
          (placed.end - placed.start) * hourPx - 3,
        );
        const duration = formatDuration(worklog.seconds);
        const geometry = {
          key: worklog.id,
          id: grid.elementId(worklog.id),
          top: (placed.start - fromHour) * hourPx + 1,
          height: blockHeight,
          lane: placed.lane,
          lanes: placed.lanes,
        };
        const index = keys.indexOf(worklog.id);
        const handlers = {
          selected: selection.has(worklog.id),
          onMouseDown: (event: MouseEvent) =>
            navigation.onPointerDown(index, event),
          onDoubleClick: () => navigation.onDoubleClick(index),
        };
        if (isWorklogDraft(worklog))
          return {
            ...geometry,
            ...handlers,
            onContextMenu: (event: MouseEvent) => {
              event.preventDefault();
              navigation.onPointerDown(index, event);
              onDraftMenu?.(worklog, { x: event.clientX, y: event.clientY });
            },
            label: `Draft: ${worklog.issueKey} ${worklog.issueSummary}, ${formatClock(worklog.startedAt, timeFormat)}, ${duration} (${worklog.reason})`,
            content: (
              <WorklogBlockPresenter
                issueKey={worklog.issueKey}
                type={issueTypeView(worklog.issueType)}
                title={worklog.issueSummary || worklog.reason}
                duration={`${duration} · ${worklog.reason}`}
                epicTone={worklog.epic ? epicTone(worklog.epic.key) : undefined}
                compact={blockHeight < compactBelow}
                selected={selection.has(worklog.id)}
                focused={grid.active && focusedKey === worklog.id}
                draft
              />
            ),
          };
        return {
          ...geometry,
          ...handlers,
          label: `${worklog.issueKey} ${worklog.issueSummary}, ${formatClock(worklog.startedAt, timeFormat)}, ${duration}`,
          content: (
            <WorklogBlockPresenter
              issueKey={worklog.issueKey}
              type={issueTypeView(worklog.issueType)}
              title={worklog.issueSummary}
              duration={duration}
              epicTone={worklog.epic ? epicTone(worklog.epic.key) : undefined}
              compact={blockHeight < compactBelow}
              selected={selection.has(worklog.id)}
              focused={grid.active && focusedKey === worklog.id}
              mark={syncMarkView('worklog', worklog)}
            />
          ),
        };
      }),
    };
  });

  const hours = [];
  for (let hour = fromHour + 1; hour < toHour; hour++) {
    hours.push({
      label: formatClock(new Date(2000, 0, 1, hour), timeFormat, {
        minutes: false,
      }),
      top: (hour - fromHour) * hourPx,
    });
  }

  return (
    <WeekCalendarLayout
      scrollRef={scrollRef}
      label="Worklogs"
      hours={hours}
      height={height}
      days={slots}
      activeDescendant={grid.activeDescendant}
      onKeyDown={grid.onKeyDown}
      onFocus={grid.onFocus}
      onBlur={grid.onBlur}
      onBackgroundMouseDown={grid.onBackgroundMouseDown}
    />
  );
}
