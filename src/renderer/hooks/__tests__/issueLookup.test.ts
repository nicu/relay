import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { IssueDetails } from '../../../shared/data/queries';
import type { ReadResult } from '../../data/useDataQuery';
import { settle } from '../../../test/settle';
import { useIssueLookup } from '../useIssueLookup';

// Not stored and nothing fetching it: the read found no issue.
const notStored: ReadResult<IssueDetails | null> = {
  data: null,
  status: 'ready',
  refreshing: false,
  syncedAt: 1,
  error: undefined,
};

/** Jira's answers to `issues.refresh`, given by the test per key. */
function jiraLookups() {
  const answers: Record<string, (found: boolean) => void> = {};
  globalThis.fakeBridge.onCommand(
    'issues.refresh',
    ({ key }: { key: string }) =>
      new Promise<boolean>((resolve) => {
        answers[key] = resolve;
      }),
  );
  return answers;
}

const askedJiraFor = () =>
  globalThis.fakeBridge.calls
    .filter((call) => call.name === 'issues.refresh')
    .map((call) => (call.params as { key: string }).key);

function showing(issueKey: string) {
  return renderHook(({ key }) => useIssueLookup(key, notStored), {
    initialProps: { key: issueKey },
  });
}

describe('a panel looking up an issue that isn’t stored', () => {
  it('asks Jira for the next issue it shows after Jira had no answer for the last', async () => {
    const answers = jiraLookups();
    const { result, rerender } = showing('ONE-1');
    await act(async () => answers['ONE-1'](false));
    expect(result.current).toMatch(/Jira didn’t return it/);

    rerender({ key: 'ONE-3' });
    await act(() => settle());
    expect(askedJiraFor()).toEqual(['ONE-1', 'ONE-3']);
    expect(result.current).toBeUndefined();
  });

  it('doesn’t show the last issue’s answer when it arrives after switching', async () => {
    const answers = jiraLookups();
    const { result, rerender } = showing('ONE-1');
    await act(() => settle());
    rerender({ key: 'ONE-3' });
    await act(() => settle());

    await act(async () => answers['ONE-1'](false));
    expect(result.current).toBeUndefined();

    await act(async () => answers['ONE-3'](false));
    expect(result.current).toMatch(/Jira didn’t return it/);
  });
});
