import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useNavigation } from '../useNavigation';

afterEach(() => vi.useRealTimers());

const start = { page: 'inbox', home: 'inbox' };

/** Main's answers to `tabs.open`, one per ask, in order. */
function tabsOpen(...answers: (() => unknown)[]) {
  let asked = 0;
  globalThis.fakeBridge.onCommand('tabs.open', () => answers[asked++]?.());
}

const asks = () =>
  globalThis.fakeBridge.calls.filter((call) => call.name === 'tabs.open')
    .length;

const after = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

describe('the window’s first tab', () => {
  it('is asked for again after a wait that grows, until main makes it', async () => {
    vi.useFakeTimers();
    tabsOpen(
      () => Promise.reject(new Error('Between accounts')),
      () => undefined,
      () => ({ id: 'tab-1' }),
    );
    renderHook(() => useNavigation(start));
    await after(0);
    expect(asks()).toBe(1);

    await after(249);
    expect(asks()).toBe(1);
    await after(1);
    expect(asks()).toBe(2);

    // Nothing made: the next wait is longer.
    await after(499);
    expect(asks()).toBe(2);
    await after(1);
    expect(asks()).toBe(3);

    // Made: no more asks.
    await after(10_000);
    expect(asks()).toBe(3);
  });

  it('isn’t asked for again once the window is gone', async () => {
    vi.useFakeTimers();
    tabsOpen(() => Promise.reject(new Error('Between accounts')));
    const { unmount } = renderHook(() => useNavigation(start));
    await after(0);
    unmount();
    await after(10_000);
    expect(asks()).toBe(1);
  });
});
