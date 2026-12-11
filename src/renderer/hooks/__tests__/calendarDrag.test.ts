import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { settle } from '../../../test/settle';
import { useCalendarDrag } from '../useCalendarDrag';
import { useCommandHandler } from '../useCommands';
import { onDay, press, pointer } from './dragHelpers';

const issue = { key: 'ONE-1', dueDate: '2026-12-07' };

// A window-hosted command: the window's handler hears the drop.
let moves: unknown[];
let restore: () => void;
beforeEach(() => {
  restore = onDay();
  moves = [];
  renderHook(() =>
    useCommandHandler('issues.changeDueDate', (params) => moves.push(params)),
  );
});
afterEach(() => restore());

function dragToTuesday() {
  const hook = renderHook(() => useCalendarDrag([issue], 'due'));
  act(() => hook.result.current.onDragStart(issue, press(50)));
  act(() => pointer('pointermove', 150));
  expect(hook.result.current.dragging).toBe('ONE-1');
  return hook;
}

describe('dragging a calendar’s chip', () => {
  it('moves its due date to the day it’s dropped on', async () => {
    dragToTuesday();
    act(() => pointer('pointerup', 150));
    await act(() => settle());
    expect(moves).toEqual([{ key: 'ONE-1', day: '2026-12-08' }]);
  });

  it('puts it back on Escape, and the drop moves nothing', async () => {
    const { result } = dragToTuesday();
    act(() => {
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    });
    expect(result.current.dragging).toBeNull();
    act(() => pointer('pointerup', 150));
    await act(() => settle());
    expect(moves).toEqual([]);
  });

  it('moves nothing when the calendar closes mid-drag and the pointer is let go after', async () => {
    const { unmount } = dragToTuesday();
    unmount();
    pointer('pointerup', 150);
    await settle();
    expect(moves).toEqual([]);
  });
});
