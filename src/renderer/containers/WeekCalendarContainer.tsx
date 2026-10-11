import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  dayStart,
  formatDuration,
  HOUR_MS,
  placeInLanes,
  type Placed,
} from '../../shared/calendar';
import type { Worklog } from '../../shared/data/models';
import { formatClock } from '../../shared/format';
import { epicTone } from '../../shared/workflow';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useListNavigation } from '../hooks/useListNavigation';
import { usePlatform } from '../hooks/usePlatform';
import { useTokenPx } from '../hooks/useTokenPx';
import {
  WeekCalendarLayout,
  type CalendarDaySlot,
} from '../layouts/WeekCalendarLayout';
import { DayHeaderPresenter } from '../presenters/DayHeaderPresenter';
import { WorklogBlockPresenter } from '../presenters/WorklogBlockPresenter';

export interface CalendarDay {
  date: string;
  label: string;
  today: boolean;
}

interface WeekCalendarContainerProps {
  days: CalendarDay[];
  worklogs: Worklog[];
  now: number;
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  /** Enter / double-click, with the selected worklogs. */
  onActivate: (worklogs: Worklog[]) => void;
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

/** Back to back from `from` (hours), in start order, each its own row. */
function stack(
  entries: { item: Worklog; start: number; end: number }[],
  from: number,
): Placed<Worklog>[] {
  let cursor = from;
  return [...entries]
    .sort((a, b) => a.start - b.start)
    .map(({ item }) => {
      const start = Math.min(24, cursor);
      cursor = Math.min(24, start + item.seconds / 3600);
      return { item, start, end: cursor, lane: 0, lanes: 1 };
    });
}

interface DayPlan {
  day: CalendarDay;
  placed: Placed<Worklog>[];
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
  now,
  selection,
  onSelectionChange,
  onActivate,
  onOpenDay,
  rangeKey,
  stacked = false,
}: WeekCalendarContainerProps) {
  const { platform } = usePlatform();
  const hourPx = useTokenPx('--hour-h');
  const minBlock = useTokenPx('--block-min-h');
  const compactBelow = useTokenPx('--block-compact-h');
  const scrollRef = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(false);
  const gridId = useId();
  // Working hours are always shown; the grid grows to fit worklogs outside
  // them. Stacked worklogs start at the start of the work day.
  const { timeFormat, workFrom, workTo } = useCalendarPrefs();

  // Place each day's worklogs in hours from its midnight.
  const plans = useMemo<DayPlan[]>(
    () =>
      days.map((day) => {
        const midnight = dayStart(day.date);
        const entries = worklogs
          .filter(
            (w) =>
              w.startedAt >= midnight && w.startedAt < midnight + 24 * HOUR_MS,
          )
          .map((w) => {
            const start = (w.startedAt - midnight) / HOUR_MS;
            return {
              item: w,
              start,
              end: Math.min(24, start + w.seconds / 3600),
            };
          });
        return {
          day,
          placed: stacked ? stack(entries, workFrom) : placeInLanes(entries),
          total: entries.reduce((sum, e) => sum + e.item.seconds, 0),
        };
      }),
    [days, worklogs, stacked, workFrom],
  );

  const all = plans.flatMap((plan) => plan.placed);
  const fromHour = Math.max(
    0,
    Math.floor(Math.min(workFrom, ...all.map((p) => p.start))),
  );
  const toHour = Math.min(
    24,
    Math.ceil(Math.max(workTo, ...all.map((p) => p.end))),
  );
  const height = (toHour - fromHour) * hourPx;

  // Keyboard order: day by day, then by start time.
  const ordered = useMemo(
    () =>
      plans.flatMap((plan, dayIndex) =>
        [...plan.placed]
          .sort((a, b) => a.start - b.start || a.lane - b.lane)
          .map((placed) => ({ placed, dayIndex })),
      ),
    [plans],
  );
  const keys = useMemo(() => ordered.map((o) => o.placed.item.id), [ordered]);
  const byId = useMemo(
    () => new Map(ordered.map((o) => [o.placed.item.id, o.placed.item])),
    [ordered],
  );

  const navigation = useListNavigation({
    keys,
    isSelectable: () => true,
    getLabel: (index) => {
      const item = ordered[index].placed.item;
      return `${item.issueKey} ${item.issueSummary}`;
    },
    selection,
    onSelectionChange,
    onActivate: (ids) =>
      onActivate(
        ids.map((id) => byId.get(id)).filter((w): w is Worklog => !!w),
      ),
    platform,
    pageSize: () => 5,
  });

  const blockId = (id: string) => `${gridId}-${id.replace(/[^\w-]/g, '_')}`;

  // Keep the cursor's block in view.
  const { focusedKey } = navigation;
  useEffect(() => {
    if (focusedKey) {
      document.getElementById(blockId(focusedKey))?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      });
    }
    // Only when the cursor moves.
  }, [focusedKey]);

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
    // Only when the range changes, not on every data refresh.
  }, [rangeKey]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      plans.length > 1
    ) {
      event.preventDefault();
      const current = ordered[navigation.focusedIndex];
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      const time = current?.placed.start ?? workFrom;
      let dayIndex =
        (current?.dayIndex ?? (step > 0 ? -1 : plans.length)) + step;
      while (
        dayIndex >= 0 &&
        dayIndex < plans.length &&
        plans[dayIndex].placed.length === 0
      )
        dayIndex += step;
      if (dayIndex < 0 || dayIndex >= plans.length) return;
      // The block nearest in time on that day.
      let best = -1;
      ordered.forEach((o, index) => {
        if (o.dayIndex !== dayIndex) return;
        if (
          best < 0 ||
          Math.abs(o.placed.start - time) <
            Math.abs(ordered[best].placed.start - time)
        )
          best = index;
      });
      navigation.moveTo(best, event.shiftKey ? 'extend' : 'select');
      return;
    }
    if (navigation.onKeyDown(event)) event.stopPropagation();
  };

  const nowHours =
    (now - dayStart(days.find((d) => d.today)?.date ?? '1970-01-01')) / HOUR_MS;

  const slots: CalendarDaySlot[] = plans.map((plan) => ({
    id: plan.day.date,
    today: plan.day.today,
    header: (
      <DayHeaderPresenter
        label={plan.day.label}
        total={plan.total > 0 ? formatDuration(plan.total) : ''}
        today={plan.day.today}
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
      const index = keys.indexOf(worklog.id);
      const blockHeight = Math.max(
        minBlock,
        (placed.end - placed.start) * hourPx - 3,
      );
      const duration = formatDuration(worklog.seconds);
      return {
        key: worklog.id,
        id: blockId(worklog.id),
        top: (placed.start - fromHour) * hourPx + 1,
        height: blockHeight,
        lane: placed.lane,
        lanes: placed.lanes,
        label: `${worklog.issueKey} ${worklog.issueSummary}, ${formatClock(worklog.startedAt, timeFormat)}, ${duration}`,
        selected: selection.has(worklog.id),
        onMouseDown: (event) => navigation.onPointerDown(index, event),
        onDoubleClick: () => navigation.onDoubleClick(index),
        content: (
          <WorklogBlockPresenter
            issueKey={worklog.issueKey}
            title={worklog.issueSummary}
            duration={duration}
            epicTone={worklog.epic ? epicTone(worklog.epic.key) : undefined}
            compact={blockHeight < compactBelow}
            selected={selection.has(worklog.id)}
            focused={active && focusedKey === worklog.id}
          />
        ),
      };
    }),
  }));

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
      activeDescendant={focusedKey ? blockId(focusedKey) : undefined}
      onKeyDown={onKeyDown}
      onFocus={() => {
        setActive(true);
        if (navigation.focusedIndex < 0 && keys.length > 0) {
          const selected = keys.findIndex((key) => selection.has(key));
          navigation.moveTo(Math.max(0, selected), 'move');
        }
      }}
      onBlur={() => setActive(false)}
      onBackgroundMouseDown={() => {
        if (selection.size > 0) onSelectionChange(new Set());
      }}
    />
  );
}
