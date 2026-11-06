import { act, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { Issue, JqlSearchResult } from '../../../shared/data/models';
import { filterIssues } from '../../../shared/issue-filters';
import { MockIssue } from '../../../test/mocks/models.mock';
import { renderApp } from '../../../test/render';
import { useJqlFilter } from '../../hooks/useJqlFilter';
import { IssueFilterBarContainer } from '../IssueFilterBarContainer';

const ISSUES = ['NW-1', 'NW-2', 'NW-3'].map((key) => MockIssue({ key }));

const answer = (
  keys: string[],
  fields: Partial<JqlSearchResult> = {},
): JqlSearchResult => ({
  issues: ISSUES.filter((issue) => keys.includes(issue.key)),
  more: false,
  partial: false,
  unsupported: [],
  error: null,
  source: 'local',
  ...fields,
});

/** A view's filter bar over three issues, its JQL in its own state. */
function View({ initial }: { initial?: string }) {
  const [jql, setJql] = useState(initial);
  const state = useJqlFilter(jql, ISSUES);
  const shown = filterIssues(
    ISSUES,
    jql ? { jql: [jql] } : {},
    Date.now(),
    undefined,
    state.keys,
  );
  return (
    <>
      <IssueFilterBarContainer
        issues={ISSUES}
        filters={jql ? { jql: [jql] } : {}}
        onToggle={() => undefined}
        onClearField={() => undefined}
        onClearAll={() => setJql(undefined)}
        total={ISSUES.length}
        shown={shown.length}
        jql={state}
        onSetJql={(text) => setJql(text || undefined)}
      />
      <output data-testid="shown">
        {shown.map((issue: Issue) => issue.key).join(' ')}
      </output>
    </>
  );
}

describe('the filter bar’s JQL', () => {
  it('is written in place of the pills, and runs only what it can read', async () => {
    const { user, bridge } = renderApp(<View />);
    bridge.answer('searchJql', (params: { jql: string }) =>
      answer(params.jql === 'type = Bug' ? ['NW-2'] : []),
    );
    act(() => bridge.dispatch('issues.editJql'));
    const field = await screen.findByTestId('issue-filter-bar-jql');
    expect(field).toHaveFocus();

    await user.type(field, 'type in Bug');
    expect(screen.getByTestId('issue-filter-bar-note')).toHaveTextContent(
      'Expected “(” after IN',
    );
    expect(screen.getByTestId('filter-bar-code-mark')).toHaveTextContent('Bug');
    await user.keyboard('{Enter}');
    expect(screen.getByTestId('issue-filter-bar-jql')).toBeInTheDocument();
    expect(screen.getByTestId('shown')).toHaveTextContent('NW-1 NW-2 NW-3');

    await user.clear(field);
    await user.type(field, 'type = Bug{Enter}');
    expect(screen.queryByTestId('issue-filter-bar-jql')).toBeNull();
    await waitFor(() =>
      expect(screen.getByTestId('shown')).toHaveTextContent(/^NW-2$/),
    );
    expect(screen.getByTestId('issue-filter-bar-pill')).toHaveTextContent(
      'JQL: type = Bug',
    );
  });

  it('shows what may match, then Jira’s answer, for a clause only Jira knows', async () => {
    const bridge = globalThis.fakeBridge;
    const unsupported = [
      {
        clause: 'status WAS Done',
        reason: 'Relay keeps no history',
        start: 0,
        end: 15,
      },
    ];
    bridge.answer('searchJql', () =>
      answer(['NW-1', 'NW-2', 'NW-3'], { partial: true, unsupported }),
    );
    let reply: (result: JqlSearchResult) => void = () => undefined;
    bridge.onCommand(
      'issues.jqlSearch',
      () => new Promise<JqlSearchResult>((resolve) => (reply = resolve)),
    );
    renderApp(<View initial="status WAS Done" />);
    await waitFor(() =>
      expect(screen.getByTestId('issue-filter-bar-note')).toHaveTextContent(
        'Asking Jira about “status WAS Done” (Relay keeps no history)',
      ),
    );
    expect(screen.getByTestId('shown')).toHaveTextContent('NW-1 NW-2 NW-3');
    expect(bridge.calls.at(-1)).toMatchObject({
      name: 'issues.jqlSearch',
      params: { jql: 'status WAS Done', within: ['NW-1', 'NW-2', 'NW-3'] },
    });

    await act(async () =>
      reply(answer(['NW-3'], { source: 'jira', unsupported })),
    );
    expect(screen.getByTestId('shown')).toHaveTextContent(/^NW-3$/);
    expect(screen.queryByTestId('issue-filter-bar-note')).toBeNull();
  });

  it('says so when Jira can’t be reached', async () => {
    const bridge = globalThis.fakeBridge;
    const partial = answer(['NW-1', 'NW-2'], {
      partial: true,
      unsupported: [
        { clause: 'status WAS Done', reason: 'no history', start: 0, end: 15 },
      ],
    });
    bridge.answer('searchJql', () => partial);
    bridge.onCommand('issues.jqlSearch', () => partial);
    renderApp(<View initial="status WAS Done" />);
    await waitFor(() =>
      expect(screen.getByTestId('issue-filter-bar-note')).toHaveTextContent(
        'it can’t be reached: showing the issues that may match',
      ),
    );
    expect(screen.getByTestId('shown')).toHaveTextContent('NW-1 NW-2');
  });

  it('points at what main can’t read in the query that runs', async () => {
    globalThis.fakeBridge.answer('searchJql', () =>
      answer([], {
        error: { message: '“soon” isn’t a date.', start: 10, end: 14 },
      }),
    );
    renderApp(<View initial="created > soon" />);
    await waitFor(() =>
      expect(screen.getByTestId('filter-bar-code-mark')).toHaveTextContent(
        'soon',
      ),
    );
  });
});
