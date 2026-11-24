import { useMemo, useRef, type MouseEvent, type PointerEvent } from 'react';
import {
  addDays,
  dayOffName,
  formatDuration,
  isoDate,
  monthWeeksOn,
  parseIsoDate,
} from '../../shared/calendar';
import {
  isWorklogDraft,
  type Worklog,
  type WorklogDraft,
} from '../../shared/data/models';
import { epicTone } from '../../shared/workflow';
import { useBlockDrag } from '../hooks/useBlockDrag';
import { useCalendarPrefs } from '../hooks/useCalendarPrefs';
import { useElementHeight } from '../hooks/useElementHeight';
import { useTokenPx } from '../hooks/useTokenPx';
import { useWorklogGridNavigation } from '../hooks/useWorklogGridNavigation';
import {
  MonthCalendarLayout,
  type MonthDaySlot,
} from '../layouts/MonthCalendarLayout';
import { DayHeaderPresenter } from '../presenters/DayHeaderPresenter';
import { MoreLinkPresenter } from '../presenters/MoreLinkPresenter';
import { useRevealEntry } from '../hooks/useRevealEntry';
import { WorklogBlockPresenter } from '../presenters/WorklogBlockPresenter';
import { ResizeHandle } from '../primitives';
import { syncMarkView } from '../view-models/syncStatus';
import { issueTypeView } from '../view-models/issueRow';

const weekdayName = new Intl.DateTimeFormat(undefined, { weekday: 'short' });
const dayMonth = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

/** What a day lists: logged time, then timesheet drafts. */
type Entry = Worklog | WorklogDraft;

interface MonthCalendarContainerProps {
  /** Any day in the month to show. */
  date: string;
  /** Entries as tall as their time (`week.display`'s `proportional`). */
  proportional: boolean;
  worklogs: Worklog[];
  /** Timesheet drafts: listed after the day's worklogs, selected and opened as they are. */
  drafts?: WorklogDraft[];
  /** An entry's menu (right-click, the Menu key, ⇧F10), at a point or under its block. */
  onEntryMenu?: (entry: Entry, at: { x: number; y: number } | Element) => void;
  today: string;
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  onActivate: (worklogs: Entry[]) => void;
  onOpenDay: (date: string) => void;
}

interface DayPlan {
  date: string;
  outside: boolean;
  worklogs: Entry[];
  /** How many of `worklogs` get a chip; the rest are `+N more`. */
  shown: number;
  /** Logged seconds; drafts don't count. */
  total: number;
}

/**
 * A month of worklogs: each day lists its worklogs (and drafts) in start
 * order. `proportional`: each as tall as its time, a working day's hours
 * filling the cell (its total, when more), so a short day shows its gap;
 * else a line each, as many as fit, with `+N more` opening the day.
 * Keyboard and selection as on the week grid.
 */
export function MonthCalendarContainer({
  date,
  proportional,
  worklogs,
  drafts = [],
  onEntryMenu,
  today,
  selection,
  onSelectionChange,
  onActivate,
  onOpenDay,
}: MonthCalendarContainerProps) {
  const chipPx = useTokenPx('--month-chip-h');
  const gapPx = useTokenPx('--month-chip-gap');
  const headerPx = useTokenPx('--month-cell-header-h');
  const insetPx = useTokenPx('--block-inset');
  const resizeHitPx = useTokenPx('--resize-hit');
  const scrollRef = useRef<HTMLDivElement>(null);
  const rowsRef = useRef<HTMLDivElement>(null);
  const rowsHeight = useElementHeight(rowsRef);

  const { weekStartsOn, dayHours, daysOff, workingDays } = useCalendarPrefs();
  // Each row starts on the user's first day of the week.
  const weeks = useMemo(
    () => monthWeeksOn(date, weekStartsOn),
    [date, weekStartsOn],
  );
  const month = parseIsoDate(date).getMonth();
  const rowHeight = rowsHeight / Math.max(1, weeks.length);
  // One line each: the chips that fit under a day's header, one at least.
  // Sized by time, every one fits.
  const capacity = proportional
    ? Infinity
    : Math.max(
        1,
        Math.floor((rowHeight - headerPx - insetPx + gapPx) / (chipPx + gapPx)),
      );

  const entries = useMemo<Entry[]>(
    () => [...worklogs, ...drafts],
    [worklogs, drafts],
  );
  // A chip drags to another day, its time of day kept; sized by its time,
  // its bottom edge changes how long it runs.
  const drag = useBlockDrag({ entries, dayOnly: true });
  const { timesOf } = drag;

  const plans = useMemo<DayPlan[]>(() => {
    const byDay = new Map<string, Entry[]>();
    for (const worklog of entries.map(timesOf)) {
      const day = isoDate(new Date(worklog.startedAt));
      byDay.set(day, [...(byDay.get(day) ?? []), worklog]);
    }
    return weeks.flatMap((week) =>
      Array.from({ length: 7 }, (_, index) => {
        const day = addDays(week, index);
        const list = (byDay.get(day) ?? []).sort(
          (a, b) => a.startedAt - b.startedAt,
        );
        return {
          date: day,
          outside: parseIsoDate(day).getMonth() !== month,
          worklogs: list,
          shown: list.length <= capacity ? list.length : capacity - 1,
          total: list.reduce(
            (sum, w) => sum + (isWorklogDraft(w) ? 0 : w.seconds),
            0,
          ),
        };
      }),
    );
  }, [entries, timesOf, weeks, month, capacity]);

  // Keyboard order: day by day, the chips in start order.
  const ordered = useMemo(
    () =>
      plans.flatMap((plan, dayIndex) =>
        plan.worklogs
          .slice(0, plan.shown)
          .map((worklog) => ({ worklog, dayIndex })),
      ),
    [plans],
  );
  // An entry asked for (Show in Timesheet): into view once drawn.
  useRevealEntry(
    scrollRef,
    ordered.map((one) => one.worklog.id),
  );
  const grid = useWorklogGridNavigation({
    ordered,
    dayCount: plans.length,
    selection,
    onSelectionChange,
    onActivate,
    pageSize: proportional ? 5 : capacity,
    onMenu: onEntryMenu,
  });
  const { navigation, keys, focusedKey } = grid;

  // A day's hours span its chips' room: each chip grows by its time, and
  // what isn't logged or drafted stays empty below them (none past the hours).
  const spareOf = (plan: DayPlan) =>
    Math.max(
      0,
      dayHours * 3600 - plan.worklogs.reduce((sum, w) => sum + w.seconds, 0),
    );

  const slots: MonthDaySlot[] = plans.map((plan) => {
    const day = parseIsoDate(plan.date);
    const off = dayOffName(plan.date, daysOff);
    // About how tall a chip is drawn: its share of the cell under the
    // header, the day's hours (its total, when more; a day off, its total).
    const chipsPx = rowHeight - headerPx - insetPx;
    const units =
      plan.worklogs.reduce((sum, w) => sum + w.seconds, 0) +
      (off === null ? spareOf(plan) : 0);
    // Room for its edge and still for a press on its body: three edges' worth.
    const resizable = (seconds: number) =>
      units > 0 && (chipsPx * seconds) / units >= 3 * resizeHitPx;
    return {
      id: plan.date,
      today: plan.date === today,
      outside: plan.outside,
      off: off !== null,
      rest: !workingDays.includes(day.getDay()),
      // A day off owes no hours: nothing left empty for them.
      ...(proportional ? { spare: off === null ? spareOf(plan) : 0 } : {}),
      header: (
        <DayHeaderPresenter
          label={
            day.getDate() === 1 ? dayMonth.format(day) : String(day.getDate())
          }
          total={plan.total > 0 ? formatDuration(plan.total) : ''}
          today={plan.date === today}
          off={off}
          onOpen={() => onOpenDay(plan.date)}
        />
      ),
      chips: plan.worklogs.slice(0, plan.shown).map((worklog) => {
        const duration = formatDuration(worklog.seconds);
        const index = keys.indexOf(worklog.id);
        const handlers = {
          key: worklog.id,
          ...(proportional ? { grow: worklog.seconds } : {}),
          id: grid.elementId(worklog.id),
          selected: selection.has(worklog.id),
          dragging: drag.dragging === worklog.id,
          onPointerDown: (event: PointerEvent<HTMLElement>) =>
            drag.onMoveStart(worklog, event),
          ...(proportional && resizable(worklog.seconds)
            ? {
                resize: (
                  <ResizeHandle
                    testId="month-chip-resize"
                    label={`Change how long ${worklog.issueKey} runs`}
                    orientation="horizontal"
                    edge="end"
                    // In minutes: a chip's height is its share of the day.
                    value={worklog.seconds / 60}
                    min={0}
                    max={24 * 60}
                    active={drag.dragging === worklog.id}
                    onPointerDown={(event) =>
                      drag.onResizeStart(worklog, event)
                    }
                  />
                ),
              }
            : {}),
          onMouseDown: (event: MouseEvent) =>
            navigation.onPointerDown(index, event),
          onDoubleClick: () => navigation.onDoubleClick(index),
          onContextMenu: (event: MouseEvent) => {
            event.preventDefault();
            navigation.onPointerDown(index, event);
            onEntryMenu?.(worklog, { x: event.clientX, y: event.clientY });
          },
        };
        if (isWorklogDraft(worklog) && worklog.timer)
          return {
            ...handlers,
            label: `Timer: ${worklog.issueKey} ${worklog.issueSummary}, ${duration}${worklog.timer.runningSince !== null ? ', running' : ''}`,
            content: (
              <WorklogBlockPresenter
                issueKey={worklog.issueKey}
                type={issueTypeView(worklog.issueType)}
                title={worklog.issueSummary}
                duration={duration}
                epicTone={worklog.epic ? epicTone(worklog.epic.key) : undefined}
                compact
                top={proportional}
                selected={selection.has(worklog.id)}
                focused={grid.active && focusedKey === worklog.id}
                timer={
                  worklog.timer.runningSince !== null ? 'running' : 'stopped'
                }
              />
            ),
          };
        if (isWorklogDraft(worklog))
          return {
            ...handlers,
            label: `${worklog.pinned ? 'Pinned draft' : 'Draft'}: ${worklog.issueKey} ${worklog.issueSummary}, ${duration} (${worklog.reason})`,
            content: (
              <WorklogBlockPresenter
                issueKey={worklog.issueKey}
                type={issueTypeView(worklog.issueType)}
                title={worklog.issueSummary || worklog.reason}
                duration={duration}
                epicTone={worklog.epic ? epicTone(worklog.epic.key) : undefined}
                compact
                top={proportional}
                selected={selection.has(worklog.id)}
                focused={grid.active && focusedKey === worklog.id}
                draft
                pinned={worklog.pinned}
              />
            ),
          };
        return {
          ...handlers,
          label: `${worklog.issueKey} ${worklog.issueSummary}, ${duration}`,
          content: (
            <WorklogBlockPresenter
              issueKey={worklog.issueKey}
              type={issueTypeView(worklog.issueType)}
              title={worklog.issueSummary}
              duration={duration}
              epicTone={worklog.epic ? epicTone(worklog.epic.key) : undefined}
              compact
              top={proportional}
              selected={selection.has(worklog.id)}
              focused={grid.active && focusedKey === worklog.id}
              mark={syncMarkView('worklog', worklog)}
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
      activeDescendant={grid.activeDescendant}
      onKeyDown={grid.onKeyDown}
      onFocus={grid.onFocus}
      onBlur={grid.onBlur}
      onBackgroundMouseDown={grid.onBackgroundMouseDown}
    />
  );
}
