import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLoaderVisible } from '../useLoaderVisible';

afterEach(() => vi.useRealTimers());

describe('a view’s loader when it shows another subject', () => {
  it('starts the new subject blank, not with the last one’s loader', async () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(
      ({ subject }) => useLoaderVisible(true, subject),
      { initialProps: { subject: 'issue:ONE-1' } },
    );
    expect(result.current).toBe('blank');
    await act(() => vi.runOnlyPendingTimersAsync());
    expect(result.current).toBe('loader');

    rerender({ subject: 'issue:ONE-3' });
    expect(result.current).toBe('blank');
  });
});
