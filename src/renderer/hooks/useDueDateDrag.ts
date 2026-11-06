import { useCallback, useEffect, useState, type PointerEvent } from 'react';
import { draggedDueDate, type DatedIssue } from '../../shared/issue-calendar';
import { cleanIpcError } from '../lib/ipcError';
import { DRAG_THRESHOLD, DROP_SETTLE_MS, dayAt } from './useBlockDrag';
import { runCommand } from './useCommands';

interface Drag {
  key: string;
  dueDate: string;
  /** Dropped: shown where it went until the data says the same. */
  dropped: boolean;
}

/**
 * Dragging an issue calendar's chips to another day, as the Timesheet's
 * month drags its blocks (`dayAt`): the due date moves as many days as the
 * drop is from the day it was picked up on. While dragged (and once dropped,
 * until its new due date arrives) the issue is drawn at `datesOf`; the drop
 * runs `issue.changeDueDate` with the day, an undo step.
 */
export function useDueDateDrag(issues: readonly DatedIssue[]) {
  const [drag, setDrag] = useState<Drag | null>(null);

  // A dropped chip lets go once its issue has the new due date (or is gone).
  useEffect(() => {
    if (!drag?.dropped) return;
    const issue = issues.find((one) => one.key === drag.key);
    if (!issue || issue.dueDate === drag.dueDate) {
      setDrag(null);
      return;
    }
    const timer = setTimeout(() => setDrag(null), DROP_SETTLE_MS);
    return () => clearTimeout(timer);
  }, [issues, drag]);

  const onDragStart = (issue: DatedIssue, event: PointerEvent<HTMLElement>) => {
    const original = issue.dueDate;
    if (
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
    let dueDate = original;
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
      dueDate = draggedDueDate(original, home, day);
      setDrag({ key: issue.key, dueDate, dropped: false });
    };
    const finish = (drop: boolean) => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      if (!live || !drop || dueDate === original) {
        setDrag(null);
        return;
      }
      setDrag({ key: issue.key, dueDate, dropped: true });
      // Refused: back where it was, and the toast says why.
      runCommand('issue.changeDueDate', { key: issue.key, day: dueDate }).catch(
        (error: unknown) => {
          setDrag(null);
          void runCommand('app.toast', {
            message: `Couldn’t move it: ${cleanIpcError(error instanceof Error ? error.message : String(error))}`,
          });
        },
      );
    };
    const onUp = () => finish(true);
    const onCancel = () => finish(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  };

  /** The issue's dates as drawn: where it's being dragged, else its own. */
  const datesOf = useCallback(
    <T extends DatedIssue>(issue: T): T =>
      drag?.key === issue.key ? { ...issue, dueDate: drag.dueDate } : issue,
    [drag],
  );

  return {
    datesOf,
    /** The key being dragged (not yet dropped), for its look. */
    dragging: drag && !drag.dropped ? drag.key : null,
    onDragStart,
  };
}
