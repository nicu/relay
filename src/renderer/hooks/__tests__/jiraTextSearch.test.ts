import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import { runCommand } from '../useCommands';
import { useJiraTextSearch } from '../useJiraTextSearch';

vi.mock('../useCommands', () => ({ runCommand: vi.fn() }));

afterEach(() => vi.useRealTimers());

describe('Jira’s text search while typing', () => {
  it('drops an older answer that arrives after a newer one', async () => {
    vi.useFakeTimers();
    const answers: Record<string, (value: unknown) => void> = {};
    vi.mocked(runCommand).mockImplementation(
      (_id, params) =>
        new Promise((resolve) => {
          answers[(params as { query: string }).query] = resolve;
        }) as never,
    );
    const { result, rerender } = renderHook(
      ({ text }) => useJiraTextSearch(text, true),
      { initialProps: { text: 'pay' } },
    );
    await act(() => vi.advanceTimersByTimeAsync(400));
    rerender({ text: 'payment' });
    await act(() => vi.advanceTimersByTimeAsync(400));
    const newer = MockIssue({ key: 'ONE-2' });
    await act(async () => answers.payment({ issues: [newer] }));
    await act(async () =>
      answers.pay({ issues: [MockIssue({ key: 'ONE-1' })] }),
    );
    expect(result.current).toEqual({ query: 'payment', issues: [newer] });
  });
});
