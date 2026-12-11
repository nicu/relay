import type { PointerEvent } from 'react';

/**
 * jsdom lays nothing out: the point's day column is Monday left of x 100,
 * Tuesday right of it (`dayAt` reads `data-calendar-day`). Returns the undo.
 */
export function onDay() {
  const days = ['2026-12-07', '2026-12-08'].map((day) => {
    const column = document.createElement('div');
    column.setAttribute('data-calendar-day', day);
    return column;
  });
  const had = document.elementsFromPoint;
  document.elementsFromPoint = (x: number) => [x < 100 ? days[0] : days[1]];
  return () => {
    document.elementsFromPoint = had;
  };
}

/** A left press on a block or chip at x, as React hands it to the hook. */
export function press(x: number) {
  const target = document.createElement('div');
  return {
    button: 0,
    clientX: x,
    clientY: 10,
    shiftKey: false,
    metaKey: false,
    ctrlKey: false,
    altKey: false,
    currentTarget: target,
    preventDefault: () => undefined,
    stopPropagation: () => undefined,
  } as unknown as PointerEvent<HTMLElement>;
}

/** The pointer moving or let go anywhere in the window, at x. */
export function pointer(type: 'pointermove' | 'pointerup', x: number) {
  window.dispatchEvent(new MouseEvent(type, { clientX: x, clientY: 10 }));
}
