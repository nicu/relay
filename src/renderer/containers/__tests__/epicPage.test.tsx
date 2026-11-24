import { screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  MockEpicChild,
  MockEpicPage,
  MockIssueDetails,
} from '../../../test/mocks/issue-models.mock';
import { MockIssue, MockIssueStatus } from '../../../test/mocks/models.mock';
import { MockEpicProgress } from '../../../test/mocks/src/shared/epic.mock';
import { renderApp } from '../../../test/render';
import { BUILT_IN_DISPLAY } from '../../../shared/issue-display';
import { EpicPageContainer } from '../EpicPageContainer';

const todo = MockIssueStatus({ name: 'To Do', category: 'new' });

/** An epic's page; APP-0 has no issues. */
function epicPage(epicKey: string) {
  const bridge = globalThis.fakeBridge;
  const children = [
    MockEpicChild({ key: 'APP-2', summary: 'A story', status: todo }),
    MockEpicChild({ key: 'D-1', summary: 'A draft', status: todo }),
  ];
  bridge.answer('epicPage', ((params: { key: string }) =>
    params.key !== 'APP-0'
      ? MockEpicPage({
          children,
          progress: MockEpicProgress({ total: 0 }),
          releases: [],
        })
      : MockEpicPage({ children: [] })) as never);
  bridge.answer('issueList', [] as never);
  bridge.answer('releases', [] as never);
  bridge.answer('projectStatuses', [] as never);
  bridge.answer('workedOn', {} as never);
  bridge.setStore('issues.filters', {});
  bridge.setStore('issues.display', {
    defaults: BUILT_IN_DISPLAY,
    views: {},
  } as never);
  const details = MockIssueDetails({
    issue: MockIssue({ key: epicKey, type: 'Epic', summary: 'The epic' }),
    dueDate: undefined,
    fixVersions: [],
  });
  return renderApp(
    <EpicPageContainer
      issueKey={epicKey}
      details={details}
      header={() => <header data-testid="test-header" />}
    />,
  );
}

afterEach(() => localStorage.clear());

describe('an epic’s page', () => {
  it('is an issue view under its head: its filter bar and its drafts first', async () => {
    epicPage('APP-1');
    expect(await screen.findByText('A story')).toBeTruthy();
    expect(screen.getByTestId('epic-page-toolbar')).toBeTruthy();
    expect(screen.getByText('Assignee: anyone')).toBeTruthy();
    const rows = screen
      .getAllByText(/A (story|draft)/)
      .map((row) => row.textContent);
    expect(rows).toEqual(['A draft', 'A story']);
  });

  it('keeps its layout per epic', async () => {
    const list = () =>
      screen
        .getByTestId('epic-page-body')
        .querySelector('[data-testid="list-issues"]');
    // Kept by main, per page (store `views`).
    globalThis.fakeBridge.setStore('views', {
      'epic:APP-1': { layout: 'board' },
    });
    const { unmount } = epicPage('APP-1');
    expect(await screen.findByText('A story')).toBeTruthy();
    expect(list()).toBeNull();
    unmount();
    // Another epic opens in its own layout, the list.
    epicPage('APP-9');
    expect(await screen.findByText('A story')).toBeTruthy();
    expect(list()).not.toBeNull();
  });

  it('says so when the epic has no issues', async () => {
    epicPage('APP-0');
    expect(await screen.findByText('No issues in this epic')).toBeTruthy();
  });
});
