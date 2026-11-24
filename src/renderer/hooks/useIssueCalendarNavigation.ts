import { useId, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { addDays } from '../../shared/calendar';
import {
  moveCalendarCursor,
  type CalendarArrow,
} from '../../shared/issue-calendar';
import {
  CALENDAR_KEYS,
  viewCommandForKeyPress,
  WEEK_KEYS,
} from '../../shared/keymap';
import { cleanIpcError } from '../lib/ipcError';
import { isMenuKey } from '../primitives';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';
import { errorMessage } from '../../shared/errors';

const ARROWS: Record<string, CalendarArrow> = {
  ArrowLeft: 'left',
  ArrowRight: 'right',
  ArrowUp: 'up',
  ArrowDown: 'down',
};

/** The Timesheet's page keys an issue calendar runs too: ⌥⌘N today, ⌥⌘E ⌥⌘W ⌥⌘M. */
const PAGE_KEYS = WEEK_KEYS.filter(
  (id) =>
    id === 'timesheet.today' ||
    id === 'timesheet.showDay' ||
    id === 'timesheet.showWeek' ||
    id === 'timesheet.showMonth',
);

/**
 * An issue calendar's cursor, keys and clicks: the day in view (`date`) and
 * an issue on it. ← → ↑ ↓ move the day (↑ ↓ through its chips first), ↵
 * opens the issue, ⌥← ⌥→ move its due date (the cursor going with it), ⌥⌘N
 * ⌥⌘E ⌥⌘W ⌥⌘M as on the Timesheet; the view's keys (`onViewKeyDown`) first.
 * `shownOn`: the issues a day shows, in order.
 */
export function useIssueCalendarNavigation({
  date,
  onDateChange,
  shownOn,
  selection,
  onSelectionChange,
  onActivate,
  onIssueMenu,
  onViewKeyDown,
  moveKeys = true,
}: {
  date: string;
  onDateChange: (date: string) => void;
  shownOn: (day: string) => readonly { key: string }[];
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  onActivate: (keys: string[]) => void;
  onIssueMenu?: (key: string, at: { x: number; y: number } | undefined) => void;
  onViewKeyDown?: (
    event: KeyboardEvent,
    focused: string | undefined,
  ) => boolean;
  /** ⌥← ⌥→ move the due date (off while another date places the issues). */
  moveKeys?: boolean;
}) {
  const { platform, keymap } = usePlatform();
  const gridId = useId();
  const [active, setActive] = useState(false);
  // The issue under the cursor on its day; the day's first when none is.
  const [cursorKey, setCursorKey] = useState<string | null>(null);

  const elementId = (key: string, day: string) =>
    `${gridId}-${key}-${day}`.replace(/[^\w-]/g, '_');
  const cursorChips = shownOn(date);
  const cursorIndex = Math.max(
    0,
    cursorChips.findIndex((issue) => issue.key === cursorKey),
  );
  const focused = cursorChips[cursorIndex]?.key;

  const select = (key: string, event?: MouseEvent) => {
    if (event && (event.metaKey || event.ctrlKey)) {
      const next = new Set(selection);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      onSelectionChange(next);
      return;
    }
    onSelectionChange(new Set([key]));
  };

  const moveCursor = (arrow: CalendarArrow) => {
    const next = moveCalendarCursor(
      { day: date, index: cursorIndex },
      arrow,
      (day) => shownOn(day).length,
    );
    const key = shownOn(next.day)[next.index]?.key ?? null;
    onDateChange(next.day);
    setCursorKey(key);
    if (key) onSelectionChange(new Set([key]));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    // The Menu key or ⇧F10: the cursor's issue's menu, under its chip.
    if (focused && onIssueMenu && isMenuKey(event)) {
      const box = document
        .getElementById(elementId(focused, date))
        ?.getBoundingClientRect();
      event.preventDefault();
      event.stopPropagation();
      onIssueMenu(focused, box && { x: box.left, y: box.bottom });
      return;
    }
    if (onViewKeyDown?.(event, focused)) return;
    // ⌥← ⌥→: its due date a day on or back, the cursor going with it.
    const move =
      moveKeys &&
      viewCommandForKeyPress(event, platform, CALENDAR_KEYS, keymap);
    if (move) {
      event.preventDefault();
      event.stopPropagation();
      if (!focused) return;
      runCommand(move as 'issues.dueDateLater', { key: focused }).then(
        () => {
          const arrow = move === 'issues.dueDateEarlier' ? -1 : 1;
          onDateChange(addDays(date, arrow));
        },
        (error: unknown) =>
          void runCommand('app.toast', {
            message: cleanIpcError(errorMessage(error)),
          }),
      );
      return;
    }
    const pageKey = viewCommandForKeyPress(event, platform, PAGE_KEYS, keymap);
    if (pageKey) {
      event.preventDefault();
      event.stopPropagation();
      void runCommand(
        pageKey as 'timesheet.today',
        (pageKey === 'timesheet.showDay' ? { date } : undefined) as never,
      );
      return;
    }
    const arrow = ARROWS[event.key];
    if (arrow && !event.metaKey && !event.ctrlKey && !event.altKey) {
      event.preventDefault();
      moveCursor(arrow);
      return;
    }
    if (event.key === 'Enter' && focused) {
      event.preventDefault();
      onActivate(
        selection.size > 1 && selection.has(focused)
          ? [...selection]
          : [focused],
      );
    }
  };

  return {
    /** Whether the grid has focus: its cursor shows. */
    active,
    /** The issue under the cursor. */
    focused,
    elementId,
    select,
    /** A press on a chip: the cursor there, and the issue selected. */
    onChipMouseDown: (key: string, day: string, event: MouseEvent) => {
      onDateChange(day);
      setCursorKey(key);
      select(key, event);
    },
    onKeyDown,
    onFocus: () => setActive(true),
    onBlur: () => setActive(false),
  };
}
