import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useStore } from '../useStore';

// Counts the times React subscribes a component to a store: a new subscribe
// function each render would unsubscribe and subscribe again every time.
const subscribes = vi.hoisted(() => ({ count: 0 }));
vi.mock('react', async (original) => {
  const react = await original<typeof import('react')>();
  const counted = new WeakMap<object, (onChange: () => void) => () => void>();
  return {
    ...react,
    useSyncExternalStore: <T>(
      subscribe: (onChange: () => void) => () => void,
      read: () => T,
    ) => {
      let wrapped = counted.get(subscribe);
      if (!wrapped) {
        wrapped = (onChange) => {
          subscribes.count++;
          return subscribe(onChange);
        };
        counted.set(subscribe, wrapped);
      }
      return react.useSyncExternalStore(wrapped, read);
    },
  };
});

describe('a view reading an app-wide store', () => {
  it('subscribes once, however often it renders', () => {
    const { rerender } = renderHook(() => useStore('app.preferences'));
    const once = subscribes.count;
    for (let i = 0; i < 5; i++) rerender();
    expect(subscribes.count).toBe(once);
  });

  it('still re-renders with the store’s new value', () => {
    const { result, rerender } = renderHook(() => useStore('app.preferences'));
    rerender();
    act(() => globalThis.fakeBridge.setPreferences({ worklogStepMinutes: 30 }));
    expect(result.current.worklogStepMinutes).toBe(30);
  });
});
