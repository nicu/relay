// @vitest-environment node
import { EventEmitter } from 'node:events';
import { describe, expect, it } from 'vitest';
import { isLeftBehind, leaveBehind } from '../left-behind';

/** A window's page: navigates, and may be gone. */
function page(destroyed = false) {
  const emitter = new EventEmitter();
  return Object.assign(emitter, { isDestroyed: () => destroyed });
}

describe('pages an account switch leaves behind', () => {
  it('drops a page’s commands from the switch until its reload commits', () => {
    const shown = page();
    expect(isLeftBehind(shown)).toBe(false);

    leaveBehind(shown);
    expect(isLeftBehind(shown)).toBe(true);
    // Twice in a row (a switch while the reload is under way) waits for one.
    leaveBehind(shown);

    shown.emit('did-navigate');
    expect(isLeftBehind(shown)).toBe(false);
    expect(shown.listenerCount('did-navigate')).toBe(0);
  });

  it('leaves a closed window alone', () => {
    const closed = page(true);
    leaveBehind(closed);
    expect(isLeftBehind(closed)).toBe(false);
  });
});
