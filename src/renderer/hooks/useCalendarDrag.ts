import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react';
import {
  draggedDate,
  movedField,
  placedDate,
  type CalendarBy,
  type DatedIssue,
} from '../../shared/issue-calendar';
import { cleanIpcError } from '../lib/ipcError';
import { DRAG_THRESHOLD, DROP_SETTLE_MS, dayAt } from './useBlockDrag';
import { runCommand } from './useCommands';
import { errorMessage } from '../../shared/errors';

interface Drag {
  key: string;
  /** The day the moved field is dragged to. */
  date: string;
  /** Dropped: shown where it went until the data says the same. */
  dropped: boolean;
}

/**
 * Dragging an issue calendar's chips to another day, as the Timesheet's
 * month drags its blocks (`dayAt`): the date that places them (`by`: its due
 * or start date; none when placed by when it was created or updated, which
 * don't drag) moves as many days as the drop is from the day it was picked
 * up on. While dragged (and once dropped, until the new date arrives) the
 * issue is drawn at `datesOf`; the drop runs `issues.changeDueDate` or
 * `issues.changeStartDate` with the day, an undo step.
 */
export function useCalendarDrag(issues: readonly DatedIssue[], by: CalendarBy) {
  const field = movedField(by);
  const [drag, setDrag] = useState<Drag | null>(null);
  // The press under way: let go unmoved if this unmounts mid-drag, so its
  // window listeners don't outlive it.
  const active = useRef<((drop: boolean) => void) | null>(null);
  useEffect(() => () => active.current?.(false), []);

  // A dropped chip lets go once its issue has the new due date (or is gone).
  useEffect(() => {
    if (!drag?.dropped) return;
    const issue = issues.find((one) => one.key === drag.key);
    if (!issue || placedDate(issue, by) === drag.date) {
      setDrag(null);
      return;
    }
    const timer = setTimeout(() => setDrag(null), DROP_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [issues, drag, by]);

  const onDragStart = (issue: DatedIssue, event: PointerEvent<HTMLElement>) => {
    const original = placedDate(issue, by);
    if (
      !field ||
      !original ||
      event.button !== 0 ||
      event.shiftKey ||
      event.metaKey ||
      event.ctrlKey
    )
      return;
    const from = { x: event.clientX, y: event.clientY };
    const home = dayAt(from.x, from.y);
    if (!home) return;
    let date = original;
    let live = false;

    const onMove = (move: globalThis.PointerEvent) => {
      if (
        !live &&
        Math.hypot(move.clientX - from.x, move.clientY - from.y) <
          DRAG_THRESHOLD
      )
        return;
      live = true;
      const day = dayAt(move.clientX, move.clientY) ?? home;
      date = draggedDate(original, home, day);
      setDrag({ key: issue.key, date, dropped: false });
    };
    const finish = (drop: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      if (active.current === finish) active.current = null;
      if (!live || !drop || date === original) {
        setDrag(null);
        return;
      }
      setDrag({ key: issue.key, date, dropped: true });
      // Refused: back where it was, and the toast says why.
      runCommand(
        field === 'startDate'
          ? 'issues.changeStartDate'
          : 'issues.changeDueDate',
        { key: issue.key, day: date },
      ).catch((error: unknown) => {
        setDrag(null);
        void runCommand('app.toast', {
          message: `Couldn’t move it: ${cleanIpcError(errorMessage(error))}`,
        });
      });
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

  /** The issue's dates as drawn: where it's being dragged, else its own. */
  const datesOf = useCallback(
    <T extends DatedIssue>(issue: T): T =>
      drag?.key === issue.key
        ? {
            ...issue,
            [field === 'startDate' ? 'startDate' : 'dueDate']: drag.date,
          }
        : issue,
    [drag, field],
  );

  return {
    datesOf,
    /** The key being dragged (not yet dropped), for its look. */
    dragging: drag && !drag.dropped ? drag.key : null,
    onDragStart,
    /** Whether chips drag at all: not when placed by created or updated. */
    movable: field !== null,
  };
}
