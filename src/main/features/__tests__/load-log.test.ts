// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createScope } from '../../account/scope';
import { registerLoadLog } from '../load-log';
import { testDatabase } from '../../../test/db';

vi.mock('electron', () => {
  throw new Error('The load log needs no Electron.');
});

/** Each event-loop monitor the load log makes, to see it's turned off. */
const monitors = vi.hoisted(
  () => [] as { enable: () => boolean; disable: () => boolean }[],
);
vi.mock('node:perf_hooks', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:perf_hooks')>();
  return {
    ...actual,
    monitorEventLoopDelay: (
      ...args: Parameters<typeof actual.monitorEventLoopDelay>
    ) => {
      const histogram = actual.monitorEventLoopDelay(...args);
      monitors.push(histogram);
      return histogram;
    },
  };
});

// The load log (docs/data-layer.md › Load log) watches one account's
// connection: a switch closes the account's scope, and the log's timer and
// event-loop monitor go with it.

afterEach(() => {
  vi.useRealTimers();
  monitors.splice(0);
});

describe('the load log', () => {
  it('stops its timer and its event-loop monitor when the account closes', () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    const scope = createScope();
    const log = registerLoadLog({
      stores: { subscribe: () => undefined },
      scope,
    } as never);

    log.watch(testDatabase());
    expect(vi.getTimerCount()).toBe(1);
    expect(monitors).toHaveLength(1);
    const disable = vi.spyOn(monitors[0], 'disable');

    scope.close();

    expect(vi.getTimerCount()).toBe(0);
    expect(disable).toHaveBeenCalledOnce();
  });
});
