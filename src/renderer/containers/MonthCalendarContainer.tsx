import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from 'react';
import {
  addDays,
  formatDuration,
  isoDate,
  monthWeeksOn,
  parseIsoDate,
} from '../../shared/calendar';
import type { Worklog } from '../../shared/data/models';
import { epicTone } from '../../shared/workflow';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useElementHeight } from '../hooks/useElementHeight';
import { useListNavigation } from '../hooks/useListNavigation';
import { usePlatform } from '../hooks/usePlatform';
import { useTokenPx } from '../hooks/useTokenPx';
import {
  MonthCalendarLayout,
  type MonthDaySlot,
} from '../layouts/MonthCalendarLayout';
import { DayHeaderPresenter } from '../presenters/DayHeaderPresenter';
import { MoreLinkPresenter } from '../presenters/MoreLinkPresenter';
import { WorklogBlockPresenter } from '../presenters/WorklogBlockPresenter';

const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dayMonth = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

interface MonthCalendarContainerProps {
  /** Any day in the month to show. */
  date: string;
  worklogs: Worklog[];
  today: string;
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  onActivate: (worklogs: Worklog[]) => void;
  onOpenDay: (date: string) => void;
}

interface DayPlan {
  date: string;
  outside: boolean;
  worklogs: Worklog[];
  /** How many of `worklogs` get a chip; the rest are `+N more`. */
  shown: number;
  total: number;
}

/**
 * A month of worklogs: each day lists its worklogs as chips in start order,
 * as many as fit, with `+N more` opening the day. Keyboard and selection as
 * on the week grid.
 */
export function MonthCalendarContainer({
  date,
  worklogs,
  today,
  selection,
  onSelectionChange,
  onActivate,
  onOpenDay,
}: MonthCalendarContainerProps) {
  const { platform } = usePlatform();
  const chipPx = useTokenPx('--month-chip-h');
  const gapPx = useTokenPx('--month-chip-gap');
  const headerPx = useTokenPx('--month-cell-header-h');
  const insetPx = useTokenPx('--block-inset');
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const rowsHeight = useElementHeight(rowsRef);
  const [active, setActive] = useState(false);
  const gridId = useId();

  const { weekStartsOn } = useCalendarPrefs();
  // Each row starts on the user's first day of the week.
  const weeks = monthWeeksOn(date, weekStartsOn);
  const month = parseIsoDate(date).getMonth();
  const rowHeight = rowsHeight / Math.max(1, weeks.length);
  // Chips that fit under a day's header; never fewer than one.
  const capacity = Math.max(
    1,
    Math.floor((rowHeight - headerPx - insetPx + gapPx) / (chipPx + gapPx)),
  );

  const plans = useMemo<DayPlan[]>(() => {
    const byDay = new Map<string, Worklog[]>();
    for (const worklog of worklogs) {
      const day = isoDate(new Date(worklog.startedAt));
      byDay.set(day, [...(byDay.get(day) ?? []), worklog]);
    }
    return weeks.flatMap((week) =>
      Array.from({ length: 7 }, (_, index) => {
        const day = addDays(week, index);
        const list = byDay.get(day) ?? [];
        return {
          date: day,
          outside: parseIsoDate(day).getMonth() !== month,
          worklogs: list,
          shown: list.length <= capacity ? list.length : capacity - 1,
          total: list.reduce((sum, w) => sum + w.seconds, 0),
        };
      }),
    );
  }, [worklogs, weeks.join(), month, capacity]);

  // Keyboard order: day by day, the visible chips in start order.
  const ordered = useMemo(
    () =>
      plans.flatMap((plan, dayIndex) =>
        plan.worklogs
          .slice(0, plan.shown)
          .map((worklog) => ({ worklog, dayIndex })),
      ),
    [plans],
  );
  const keys = useMemo(() => ordered.map((o) => o.worklog.id), [ordered]);
  const byId = useMemo(
    () => new Map(ordered.map((o) => [o.worklog.id, o.worklog])),
    [ordered],
  );

  const navigation = useListNavigation({
    keys,
    isSelectable: () => true,
    getLabel: (index) =>
      `${ordered[index].worklog.issueKey} ${ordered[index].worklog.issueSummary}`,
    selection,
    onSelectionChange,
    onActivate: (ids) =>
      onActivate(
        ids.map((id) => byId.get(id)).filter((w): w is Worklog => !!w),
      ),
    platform,
    pageSize: () => capacity,
  });

  const chipId = (id: string) => `${gridId}-${id.replace(/[^\w-]/g, '_')}`;
  const { focusedKey } = navigation;
  useEffect(() => {
    if (focusedKey) {
      document.getElementById(chipId(focusedKey))?.scrollIntoView({
        block: 'nearest',
        inline: 'nearest',
      });
    }
    // Only when the cursor moves.
  }, [focusedKey]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey
    ) {
      event.preventDefault();
      const current = ordered[navigation.focusedIndex];
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      let dayIndex =
        (current?.dayIndex ?? (step > 0 ? -1 : plans.length)) + step;
      while (
        dayIndex >= 0 &&
        dayIndex < plans.length &&
        plans[dayIndex].shown === 0
      )
        dayIndex += step;
      const index = ordered.findIndex((o) => o.dayIndex === dayIndex);
      if (index >= 0)
        navigation.moveTo(index, event.shiftKey ? 'extend' : 'select');
      return;
    }
    if (navigation.onKeyDown(event)) event.stopPropagation();
  };

  const slots: MonthDaySlot[] = plans.map((plan) => {
    const day = parseIsoDate(plan.date);
    return {
      id: plan.date,
      today: plan.date === today,
      outside: plan.outside,
      header: (
        <DayHeaderPresenter
          label={
            day.getDate() === 1 ? dayMonth.format(day) : String(day.getDate())
          }
          total={plan.total > 0 ? formatDuration(plan.total) : ''}
          today={plan.date === today}
          onOpen={() => onOpenDay(plan.date)}
        />
      ),
      chips: plan.worklogs.slice(0, plan.shown).map((worklog) => {
        const index = keys.indexOf(worklog.id);
        const duration = formatDuration(worklog.seconds);
        return {
          key: worklog.id,
          id: chipId(worklog.id),
          label: `${worklog.issueKey} ${worklog.issueSummary}, ${duration}`,
          selected: selection.has(worklog.id),
          onMouseDown: (event) => navigation.onPointerDown(index, event),
          onDoubleClick: () => navigation.onDoubleClick(index),
          content: (
            <WorklogBlockPresenter
              issueKey={worklog.issueKey}
              title={worklog.issueSummary}
              duration={duration}
              epicTone={worklog.epic ? epicTone(worklog.epic.key) : undefined}
              compact
              selected={selection.has(worklog.id)}
              focused={active && focusedKey === worklog.id}
            />
          ),
        };
      }),
      more:
        plan.worklogs.length > plan.shown ? (
          <MoreLinkPresenter
            count={plan.worklogs.length - plan.shown}
            onOpen={() => onOpenDay(plan.date)}
          />
        ) : undefined,
    };
  });

  const rows: MonthDaySlot[][] = weeks.map((_, row) =>
    slots.slice(row * 7, row * 7 + 7),
  );
  const weekdays = Array.from({ length: 7 }, (_, index) =>
    weekdayName.format(parseIsoDate(addDays(weeks[0], index))),
  );

  return (
    <MonthCalendarLayout
      scrollRef={scrollRef}
      rowsRef={rowsRef}
      label="Worklogs"
      weekdays={weekdays}
      weeks={rows}
      activeDescendant={focusedKey ? chipId(focusedKey) : undefined}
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
