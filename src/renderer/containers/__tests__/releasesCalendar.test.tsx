import { act, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import { renderApp } from '../../../test/render';
import { BUILT_IN_DISPLAY } from '../../../shared/issue-display';
import type { IssueFilters } from '../../../shared/issue-filters';
import { releaseLanes } from '../../../shared/release-lanes';
import { upcomingReleases } from '../../../shared/release-readiness';
import { ReleasesPageContainer } from '../ReleasesPageContainer';

// Sun 22 Nov 2026: 3.8.3 is the overdue Current, 3.5.0 and 3.8.0 were
// superseded without being marked released, ADMINUI's has no day.
const version = (name: string, releaseDate?: string) => ({ name, releaseDate });
const OPEN = {
  DATA: [
    version('BE - 3.8.3', '2026-11-20'),
    version('BE - 3.8.0', '2026-11-19'),
  ],
  PAY: [
    version('FE - 3.8.3', '2026-11-20'),
    version('BE - 3.5.0', '2026-11-04'),
  ],
  INSURANCE: [version('ADMINUI - 2.77.0')],
};

const releaseChips = () =>
  screen
    .queryAllByTestId('release-chip')
    .map((chip) => chip.getAttribute('data-release'))
    .sort();
const issueChips = () =>
  screen
    .queryAllByTestId('worklog-block')
    .map((chip) => chip.getAttribute('data-issue-key'))
    .filter(Boolean)
    .sort();

async function calendar(views: Record<string, IssueFilters> = {}) {
  const bridge = globalThis.fakeBridge;
  const issues = [
    MockIssue({
      key: 'DATA-310',
      projectKey: 'DATA',
      fixVersions: ['BE - 3.8.3'],
    }),
    MockIssue({
      key: 'PAY-12',
      projectKey: 'PAY',
      fixVersions: ['FE - 3.8.3'],
    }),
  ];
  bridge.answer('issueList', ((params: { view: string }) =>
    params.view === 'releases' ? issues : []) as never);
  bridge.answer('releases', upcomingReleases(OPEN) as never);
  bridge.answer('releaseLanes', releaseLanes(OPEN, {}, '2026-11-22') as never);
  bridge.answer('workedOn', {} as never);
  bridge.answer('projectStatuses', [] as never);
  bridge.setStore('issues.filters', views);
  bridge.setStore('issues.display', {
    defaults: BUILT_IN_DISPLAY,
    views: {},
  } as never);
  localStorage.setItem('relay.releases.mode', JSON.stringify('calendar'));
  const app = renderApp(<ReleasesPageContainer />);
  await screen.findByTestId('issue-calendar', {}, { timeout: 4000 });
  return app;
}

const count = () => screen.getByTestId('issue-filter-bar-count');

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ['Date'],
    now: new Date(2026, 10, 22, 12),
  });
});
afterEach(() => {
  vi.useRealTimers();
  localStorage.clear();
});

describe('the Releases calendar’s filter', () => {
  it('is of releases: their count, and no assignee', async () => {
    await calendar();
    await waitFor(() => expect(releaseChips()).toHaveLength(4));
    expect(count()).toHaveTextContent('4 releases');
    expect(screen.queryByText('Assignee: anyone')).toBeNull();
  });

  it('narrows the chips and their issues by project', async () => {
    const { bridge } = await calendar();
    await waitFor(() => expect(releaseChips()).toHaveLength(4));
    act(() =>
      bridge.setStore('issues.filters', {
        'releases:calendar': { project: ['DATA'] },
      }),
    );
    await waitFor(() =>
      expect(releaseChips()).toEqual(['BE - 3.8.0', 'BE - 3.8.3']),
    );
    expect(issueChips()).toEqual(['DATA-310']);
    expect(count()).toHaveTextContent('2 of 4 releases');
  });

  it('narrows by a role within a line', async () => {
    await calendar({
      'releases:calendar': { release: ['is:current', 'line:FE'] },
    });
    await waitFor(() => expect(releaseChips()).toEqual(['FE - 3.8.3']));
    expect(issueChips()).toEqual(['PAY-12']);
  });

  it('is late only for an overdue Current', async () => {
    await calendar({ 'releases:calendar': { release: ['is:late'] } });
    await waitFor(() =>
      expect(releaseChips()).toEqual(['BE - 3.8.3', 'FE - 3.8.3']),
    );
  });

  it('keeps the grid when nothing matches', async () => {
    await calendar({ 'releases:calendar': { project: ['INSURANCE'] } });
    await waitFor(() => expect(count()).toHaveTextContent('0 of 4 releases'));
    expect(screen.getByTestId('issue-calendar')).toBeVisible();
    expect(releaseChips()).toEqual([]);
  });

  it('leaves the list’s issue filters out', async () => {
    await calendar({ releases: { assignee: ['nobody-here'] } });
    await waitFor(() => expect(releaseChips()).toHaveLength(4));
    // Both issues still there: unmeasured, a day's folded into +N.
    await waitFor(() =>
      expect(screen.getByTestId('more-link')).toHaveTextContent('+2 more'),
    );
  });
});
