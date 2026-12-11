import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import {
  movedEntry,
  resizedEntry,
  type EntryTimes,
} from '../../shared/timesheet-drag';
import { cleanIpcError } from '../lib/ipcError';
import { runCommand } from './useCommands';
import { useStore } from './useStore';
import { errorMessage } from '../../shared/errors';

/** px the pointer travels before a press becomes a drag (a click stays a click). */
export const DRAG_THRESHOLD = 4;
/** How long a dropped block waits for its new times to arrive before it lets go. */
export const DROP_SETTLE_MS = 3000;
/**
 * After its write: windows hear of changes at most every 200 ms
 * (main/sync/announce.ts), then read them.
 */
export const WRITTEN_SETTLE_MS = 600;

type Entry = EntryTimes & { id: string };

interface Drag {
  id: string;
  times: EntryTimes;
  /** Dropped: shown where it went until the data says the same. */
  dropped: boolean;
  /** When it was dropped, and when main wrote it (ms). */
  droppedAt?: number;
  writtenAt?: number;
}

/**
 * When a dropped block lets go of its drawn times if its data hasn't caught
 * up: a moment after main wrote it, else a while after the drop.
 */
export function dropReleaseAt(
  { droppedAt, writtenAt }: { droppedAt?: number; writtenAt?: number },
  now: number,
) {
  return Math.min(
    (droppedAt ?? now) + DROP_SETTLE_MS,
    writtenAt === undefined ? Infinity : writtenAt + WRITTEN_SETTLE_MS,
  );
}

/** A day's cell as drawn: its id and its box on screen. */
export interface DayBox {
  day: string;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/**
 * The day straight above or below a point: of the cells spanning its x, the
 * nearest by y (the month's rows), or null when none does.
 */
export function dayAcross(boxes: readonly DayBox[], x: number, y: number) {
  let best: { day: string; distance: number } | null = null;
  for (const box of boxes) {
    if (x < box.left || x >= box.right) continue;
    const distance =
      y < box.top ? box.top - y : y > box.bottom ? y - box.bottom : 0;
    if (!best || distance < best.distance) best = { day: box.day, distance };
  }
  return best?.day ?? null;
}

/**
 * The day column under a point: `data-calendar-day` on the layout's column.
 * Off the grid's shown part (under the status bar, past the window's edge)
 * nothing is hit there, so it's the column across from it: a block dropped
 * an hour below the fold still goes to the day the pointer is on.
 */
export function dayAt(x: number, y: number) {
  for (const element of document.elementsFromPoint(x, y)) {
    const day = element
      .closest('[data-calendar-day]')
      ?.getAttribute('data-calendar-day');
    if (day) return day;
  }
  const boxes = [...document.querySelectorAll('[data-calendar-day]')].map(
    (element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return {
        day: element.getAttribute('data-calendar-day') ?? '',
        left,
        right,
        top,
        bottom,
      };
    },
  );
  return dayAcross(boxes, x, y);
}

/**
 * How tall an hour of `entry` is drawn: the grid's hour, else its block's
 * height for its time (a month chip sized by its time); null when unknown.
 */
export function pxPerHour(
  hourPx: number | undefined,
  blockPx: number | undefined,
  seconds: number,
) {
  if (hourPx) return hourPx;
  if (!blockPx || seconds <= 0) return null;
  return blockPx / (seconds / 3600);
}

/**
 * Dragging the Timesheet's blocks: a block's body moves it to another time
 * and day, its bottom edge changes its length, both in worklog steps. While
 * dragged (and once dropped, until its new times arrive) the block is drawn
 * at `timesOf`; the drop runs `worklogs.move` or `worklogs.resize`, an undo
 * step. `dayOnly`: start times aren't drawn (stacked, the month), so a move
 * changes only the day; lengths still are, so the edge still resizes.
 */
export function useBlockDrag({
  entries,
  hourPx,
  dayOnly = false,
  drawnAt,
}: {
  entries: readonly Entry[];
  /** How tall an hour is drawn; none where only days are. */
  hourPx?: number;
  dayOnly?: boolean;
  /**
   * Where an entry's block starts as drawn, epoch ms, when not at its real
   * time (stacked): a timer's end then drags as far as the current time's line.
   */
  drawnAt?: (id: string) => number | undefined;
}) {
  const stepMinutes = useStore('app.preferences').worklogStepMinutes;
  const [drag, setDrag] = useState<Drag | null>(null);
  // The press under way: let go unmoved if this unmounts mid-drag, so its
  // window listeners don't outlive it.
  const active = useRef<((drop: boolean) => void) | null>(null);
  useEffect(() => () => active.current?.(false), []);

  // A dropped block lets go once its entry has the new times (or is gone),
  // else a moment after its write (undone at once, the new times may never
  // arrive: changes reach windows a fifth of a second apart, together), else
  // after a while. Counted from the drop and the write, whatever re-renders.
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
    const timer = setTimeout(
      () => setDrag(null),
      Math.max(0, dropReleaseAt(drag, Date.now()) - Date.now()),
    );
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
    // An hour's height for the edge: the grid's, else the block's own
    // (a month chip as tall as its time).
    const scale =
      mode === 'resize'
        ? pxPerHour(
            hourPx,
            event.currentTarget
              .closest('[data-block-key]')
              ?.getBoundingClientRect().height,
            entry.seconds,
          )
        : null;
    if (mode === 'resize') {
      if (!scale) return;
      // The edge's own press: the block under it doesn't start a move.
      event.preventDefault();
      event.stopPropagation();
    }
    const original: EntryTimes = {
      startedAt: entry.startedAt,
      seconds: entry.seconds,
    };
    // A timer's entry is real time (docs/plans/playbooks.md › Timers): it
    // moves by the minute, by the worklog step while ⌥ or ⇧ is held, and
    // never ends past now.
    const timed = 'timer' in entry && !!entry.timer;
    const stepOf = (move: globalThis.PointerEvent) =>
      timed && !move.altKey && !move.shiftKey ? 1 : stepMinutes;
    // Stacked, its block isn't at its real time: its end goes as far as the
    // current time's line as drawn, starting earlier when it grows past now.
    const drawn = timed && mode === 'resize' ? drawnAt?.(entry.id) : undefined;
    let times = original;
    let live = false;

    const onMove = (move: globalThis.PointerEvent) => {
      const dx = move.clientX - from.x;
      const dy = move.clientY - from.y;
      if (!live && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
      live = true;
      times =
        mode === 'resize'
          ? resizedEntry(original, {
              hours: dy / (scale ?? 1),
              stepMinutes: stepOf(move),
              ...(timed ? { endsBy: Date.now() } : {}),
              ...(drawn !== undefined
                ? { drawnRoom: Math.floor((Date.now() - drawn) / 1000) }
                : {}),
            })
          : movedEntry(original, {
              day: dayAt(move.clientX, move.clientY) ?? home,
              hours: hourPx && !dayOnly ? dy / hourPx : 0,
              stepMinutes: stepOf(move),
              ...(timed ? { endsBy: Date.now() } : {}),
            });
      setDrag({ id: entry.id, times, dropped: false });
    };
    const finish = (drop: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      if (active.current === finish) active.current = null;
      const changed =
        times.startedAt !== original.startedAt ||
        times.seconds !== original.seconds;
      if (!live || !drop || !changed) {
        setDrag(null);
        return;
      }
      setDrag({ id: entry.id, times, dropped: true, droppedAt: Date.now() });
      const done =
        mode === 'move'
          ? runCommand('worklogs.move', {
              id: entry.id,
              startedAt: times.startedAt,
            })
          : times.startedAt !== original.startedAt
            ? runCommand('timers.adjust', {
                id: entry.id,
                startedAt: times.startedAt,
                seconds: times.seconds,
              })
            : runCommand('worklogs.resize', {
                id: entry.id,
                seconds: times.seconds,
              });
      void done.then(
        // Written: the data follows within a moment.
        () =>
          setDrag((now) =>
            now?.id === entry.id && now.dropped
              ? { ...now, writtenAt: Date.now() }
              : now,
          ),
        // Refused: back where it was, and the toast says why.
        (error: unknown) => {
          setDrag(null);
          void runCommand('app.toast', {
            message: `Couldn’t ${mode} it: ${cleanIpcError(errorMessage(error))}`,
          });
        },
      );
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    // Escape puts it back, and goes no further while it's dragged.
    const onKey = (key: KeyboardEvent) => {
      if (key.key !== 'Escape') return;
      if (live) {
        key.preventDefault();
        key.stopPropagation();
      }
      finish(false);
    };
    active.current?.(false);
    active.current = finish;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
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
