import { useCallback, useEffect, useState, type PointerEvent } from 'react';
import {
  movedEntry,
  resizedEntry,
  type EntryTimes,
} from '../../shared/timesheet-drag';
import { cleanIpcError } from '../lib/ipcError';
import { runCommand } from './useCommands';
import { useStore } from './useStore';

/** px the pointer travels before a press becomes a drag (a click stays a click). */
export const DRAG_THRESHOLD = 4;
/** How long a dropped block waits for its new times to arrive before it lets go. */
export const DROP_SETTLE_MS = 3000;

type Entry = EntryTimes & { id: string };

interface Drag {
  id: string;
  times: EntryTimes;
  /** Dropped: shown where it went until the data says the same. */
  dropped: boolean;
}

/** The day column under a point: `data-calendar-day` on the layout's column. */
export function dayAt(x: number, y: number) {
  for (const element of document.elementsFromPoint(x, y)) {
    const day = element
      .closest('[data-calendar-day]')
      ?.getAttribute('data-calendar-day');
    if (day) return day;
  }
  return null;
}

/**
 * Dragging the Timesheet's blocks: a block's body moves it to another time
 * and day, its bottom edge changes its length, both in worklog steps. While
 * dragged (and once dropped, until its new times arrive) the block is drawn
 * at `timesOf`; the drop runs `worklog.move` or `worklog.resize`, an undo
 * step. `dayOnly`: start times aren't drawn (stacked, the month), so a move
 * changes only the day.
 */
export function useBlockDrag({
  entries,
  hourPx,
  dayOnly = false,
}: {
  entries: readonly Entry[];
  /** How tall an hour is drawn; none where only days are. */
  hourPx?: number;
  dayOnly?: boolean;
}) {
  const stepMinutes = useStore('app.preferences').worklogStepMinutes;
  const [drag, setDrag] = useState<Drag | null>(null);

  // A dropped block lets go once its entry has the new times (or is gone).
  useEffect(() => {
    if (!drag?.dropped) return;
    const entry = entries.find((one) => one.id === drag.id);
    if (
      !entry ||
      (entry.startedAt === drag.times.startedAt &&
        entry.seconds === drag.times.seconds)
    ) {
      setDrag(null);
      return;
    }
    const timer = setTimeout(() => setDrag(null), DROP_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [entries, drag]);

  const start = (
    entry: Entry,
    mode: 'move' | 'resize',
    event: PointerEvent<HTMLElement>,
  ) => {
    if (event.button !== 0 || event.shiftKey || event.metaKey || event.ctrlKey)
      return;
    const from = { x: event.clientX, y: event.clientY };
    const home = dayAt(from.x, from.y);
    if (!home) return;
    if (mode === 'resize') {
      // The edge's own press: the block under it doesn't start a move.
      event.preventDefault();
      event.stopPropagation();
    }
    const original: EntryTimes = {
      startedAt: entry.startedAt,
      seconds: entry.seconds,
    };
    let times = original;
    let live = false;

    const onMove = (move: globalThis.PointerEvent) => {
      const dx = move.clientX - from.x;
      const dy = move.clientY - from.y;
      if (!live && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      live = true;
      const hours = hourPx && !dayOnly ? dy / hourPx : 0;
      times =
        mode === 'resize'
          ? resizedEntry(original, { hours, stepMinutes })
          : movedEntry(original, {
              day: dayAt(move.clientX, move.clientY) ?? home,
              hours,
              stepMinutes,
            });
      setDrag({ id: entry.id, times, dropped: false });
    };
    const finish = (drop: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      const changed =
        times.startedAt !== original.startedAt ||
        times.seconds !== original.seconds;
      if (!live || !drop || !changed) {
        setDrag(null);
        return;
      }
      setDrag({ id: entry.id, times, dropped: true });
      const done =
        mode === 'move'
          ? runCommand('worklog.move', {
              id: entry.id,
              startedAt: times.startedAt,
            })
          : runCommand('worklog.resize', {
              id: entry.id,
              seconds: times.seconds,
            });
      // Refused: back where it was, and the toast says why.
      done.catch((error: unknown) => {
        setDrag(null);
        void runCommand('app.toast', {
          message: `Couldn’t ${mode} it: ${cleanIpcError(error instanceof Error ? error.message : String(error))}`,
        });
      });
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  /** The entry's times as drawn: where it's being dragged, else its own. */
  const timesOf = useCallback(
    <T extends Entry>(entry: T): T =>
      drag?.id === entry.id ? { ...entry, ...drag.times } : entry,
    [drag],
  );

  return {
    timesOf,
    /** The id being dragged (not yet dropped), for its look. */
    dragging: drag && !drag.dropped ? drag.id : null,
    /** A block's body: pressed and dragged, it moves. */
    onMoveStart: (entry: Entry, event: PointerEvent<HTMLElement>) =>
      start(entry, 'move', event),
    /** A block's bottom edge: dragged, it changes its length. */
    onResizeStart: (entry: Entry, event: PointerEvent<HTMLElement>) =>
      start(entry, 'resize', event),
  };
}
