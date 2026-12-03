import {
  useEffect,
  useEffectEvent,
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
} from 'react';
import type { Worklog, WorklogDraft } from '../../shared/data/models';
import { viewCommandForKeyPress, WEEK_KEYS } from '../../shared/keymap';
import { runCommand } from './useCommands';
import { readPeek, setPeek } from './usePeek';
import { isMenuKey } from '../primitives';
import { useListNavigation } from './useListNavigation';
import { usePlatform } from './usePlatform';

/** A worklog or a timesheet draft on the grid, in keyboard order. */
export interface WorklogGridEntry {
  worklog: Worklog | WorklogDraft;
  /** Which day (column or cell) it is on. */
  dayIndex: number;
  /** Hours from its day's midnight: ← → land nearest in time; else first. */
  start?: number;
}

/**
 * Keyboard and selection for the week and month grids: the list keys walk
 * `ordered`, ← → step to the nearest non-empty day, Space peeks at the
 * cursor's issue (Esc closes it), the cursor's worklog stays in view, and
 * focusing the grid puts the cursor on the selection.
 */
export function useWorklogGridNavigation({
  ordered,
  dayCount,
  selection,
  onSelectionChange,
  onActivate,
  pageSize,
  fallbackStart,
  onMenu,
}: {
  ordered: WorklogGridEntry[];
  dayCount: number;
  selection: ReadonlySet<string>;
  onSelectionChange: (next: ReadonlySet<string>) => void;
  onActivate: (worklogs: (Worklog | WorklogDraft)[]) => void;
  pageSize: number;
  /** Where ← → measure from when no worklog has the cursor. */
  fallbackStart?: number;
  /** The cursor's entry's menu, from the Menu key or ⇧F10. */
  onMenu?: (entry: Worklog | WorklogDraft, anchor: Element) => void;
}) {
  const { platform, keymap } = usePlatform();
  const [active, setActive] = useState(false);
  const gridId = useId();

  const keys = useMemo(() => ordered.map((o) => o.worklog.id), [ordered]);
  const byId = useMemo(
    () => new Map(ordered.map((o) => [o.worklog.id, o.worklog])),
    [ordered],
  );

  const navigation = useListNavigation({
    keys,
    isSelectable: () => true,
    getLabel: (index) => {
      const { worklog } = ordered[index];
      return `${worklog.issueKey} ${worklog.issueSummary}`;
    },
    selection,
    onSelectionChange,
    onActivate: (ids) =>
      onActivate(
        ids
          .map((id) => byId.get(id))
          .filter((w): w is Worklog | WorklogDraft => !!w),
      ),
    platform,
    pageSize: () => pageSize,
  });

  const elementId = (id: string) => `${gridId}-${id.replace(/[^\w-]/g, '_')}`;

  // Keep the cursor's worklog in view.
  const { focusedKey } = navigation;
  const reveal = useEffectEvent((key: string) => {
    document.getElementById(elementId(key))?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
  });
  // Only when the cursor moves.
  useEffect(() => {
    if (focusedKey) reveal(focusedKey);
  }, [focusedKey]);

  const onKeyDown = (event: KeyboardEvent) => {
    // The Menu key or ⇧F10: the cursor's entry's menu, under it.
    const focusedEntry = ordered[navigation.focusedIndex]?.worklog;
    if (focusedEntry && onMenu && isMenuKey(event)) {
      const element = document.getElementById(elementId(focusedEntry.id));
      if (element) {
        event.preventDefault();
        event.stopPropagation();
        onMenu(focusedEntry, element);
        return;
      }
    }
    // ⌫ (the keymap's `worklogs.delete`): the selection, else the cursor's.
    if (viewCommandForKeyPress(event, platform, ['worklogs.delete'], keymap)) {
      const focused = ordered[navigation.focusedIndex]?.worklog.id;
      const ids =
        selection.size > 0 ? [...selection] : focused ? [focused] : [];
      if (ids.length > 0) {
        event.preventDefault();
        event.stopPropagation();
        void runCommand('worklogs.delete', { ids });
        return;
      }
    }
    // Space peeks at the cursor's entry's issue (selecting it), Space on it
    // again closes it; Esc closes a peek before it clears the selection.
    const listKey = viewCommandForKeyPress(
      event,
      platform,
      ['issues.peek', 'list.clearSelection'],
      keymap,
    );
    if (listKey === 'issues.peek' && focusedEntry) {
      event.preventDefault();
      event.stopPropagation();
      navigation.moveTo(navigation.focusedIndex, 'select');
      void runCommand('issues.peek', { key: focusedEntry.issueKey });
      return;
    }
    if (listKey === 'list.clearSelection' && readPeek() !== null) {
      event.preventDefault();
      event.stopPropagation();
      setPeek(null);
      return;
    }
    // The page's own keys: ⌥← ⌥→ step, T today, D W M the range.
    const pageKey = viewCommandForKeyPress(
      event,
      platform,
      WEEK_KEYS.filter((id) => id !== 'worklogs.delete'),
      keymap,
    );
    if (pageKey) {
      event.preventDefault();
      event.stopPropagation();
      void runCommand(pageKey, undefined);
      return;
    }
    if (
      (event.key === 'ArrowLeft' || event.key === 'ArrowRight') &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      dayCount > 1
    ) {
      event.preventDefault();
      const current = ordered[navigation.focusedIndex];
      const step = event.key === 'ArrowLeft' ? -1 : 1;
      const time = current?.start ?? fallbackStart ?? 0;
      let dayIndex = (current?.dayIndex ?? (step > 0 ? -1 : dayCount)) + step;
      while (
        dayIndex >= 0 &&
        dayIndex < dayCount &&
        !ordered.some((o) => o.dayIndex === dayIndex)
      )
        dayIndex += step;
      if (dayIndex < 0 || dayIndex >= dayCount) return;
      // The worklog nearest in time on that day.
      let best = -1;
      ordered.forEach((o, index) => {
        if (o.dayIndex !== dayIndex) return;
        if (
          best < 0 ||
          Math.abs((o.start ?? 0) - time) <
            Math.abs((ordered[best].start ?? 0) - time)
        )
          best = index;
      });
      navigation.moveTo(best, event.shiftKey ? 'extend' : 'select');
      return;
    }
    if (navigation.onKeyDown(event)) event.stopPropagation();
  };

  const onFocus = () => {
    setActive(true);
    if (navigation.focusedIndex < 0 && keys.length > 0) {
      const selected = keys.findIndex((key) => selection.has(key));
      navigation.moveTo(Math.max(0, selected), 'move');
    }
  };

  return {
    navigation,
    keys,
    focusedKey,
    /** Whether the grid has focus: the cursor's worklog shows it. */
    active,
    elementId,
    activeDescendant: focusedKey ? elementId(focusedKey) : undefined,
    onKeyDown,
    onFocus,
    onBlur: () => setActive(false),
    onBackgroundMouseDown: () => {
      if (selection.size > 0) onSelectionChange(new Set());
    },
  };
}
