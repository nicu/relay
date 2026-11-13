// @vitest-environment node
import { EventEmitter } from 'node:events';
import { describe, expect, it, vi } from 'vitest';
import { CommandBus } from '../../core/commands';
import { StoreHub } from '../../core/stores';
import { createScope } from '../scope';

vi.mock('electron', () => ({
  BrowserWindow: { getFocusedWindow: () => null },
  webContents: { getAllWebContents: () => [] },
}));

describe('An account’s scope', () => {
  it('stops its listeners and timers when it closes, last first', () => {
    vi.useFakeTimers();
    const scope = createScope();
    // Electron's `app` is an EventEmitter too.
    const app = new EventEmitter() as unknown as Parameters<
      typeof scope.on
    >[0] &
      EventEmitter;
    const heard = vi.fn();
    const ticked = vi.fn();
    const order: string[] = [];
    scope.on(app, 'focus', heard);
    scope.interval(ticked, 1000);
    scope.add(() => order.push('first'));
    scope.add(() => order.push('second'));

    app.emit('focus');
    vi.advanceTimersByTime(1000);
    scope.close();
    app.emit('focus');
    vi.advanceTimersByTime(5000);

    expect(heard).toHaveBeenCalledTimes(1);
    expect(ticked).toHaveBeenCalledTimes(1);
    expect(order).toEqual(['second', 'first']);
    expect(scope.closed).toBe(true);
    vi.useRealTimers();
  });

  it('keeps closing when one thing fails to stop', () => {
    const scope = createScope();
    const stopped = vi.fn();
    scope.add(stopped);
    scope.add(() => {
      throw new Error('already gone');
    });
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    scope.close();
    expect(stopped).toHaveBeenCalled();
  });
});

describe('Commands and stores of an account', () => {
  it('lets the next account register the same commands once the last one closed', async () => {
    const bus = new CommandBus();
    const first = createScope();
    bus.scoped(first).handle('accounts.add', () => 'first' as never);
    expect(() => bus.handle('accounts.add', () => undefined)).toThrow();

    first.close();
    const second = createScope();
    bus.scoped(second).handle('accounts.add', () => 'second' as never);
    expect(await bus.run('accounts.add', undefined, null)).toBe('second');
  });

  it('runs nothing for an account that has closed', async () => {
    const bus = new CommandBus();
    const ran = vi.fn();
    bus.handle('accounts.add', ran);
    const scope = createScope();
    const view = bus.scoped(scope);
    scope.close();
    await view.run('accounts.add', undefined, null);
    expect(ran).not.toHaveBeenCalled();
  });

  it('keeps an account’s store readable until the next defines it, and drops late writes', () => {
    const hub = new StoreHub();
    const heard = vi.fn();
    const first = createScope();
    const view = hub.scoped(first);
    view.define('errors.unseen', 3);
    view.subscribe(heard);

    first.close();
    view.set('errors.unseen', 9);
    expect(hub.get('errors.unseen')).toBe(3);

    hub.scoped(createScope()).define('errors.unseen', 0);
    expect(hub.get('errors.unseen')).toBe(0);
    // The closed account's listener heard nothing of the next one.
    expect(heard).not.toHaveBeenCalled();
  });
});
