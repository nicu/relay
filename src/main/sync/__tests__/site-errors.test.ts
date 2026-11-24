// @vitest-environment node
import { NetworkError } from 'jira.js/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { issueHarness, refused } from './issue-data-harness';

vi.mock('electron', () => {
  throw new Error('the sync needs no Electron');
});

// What the site's reads meet on the way is on
// the Errors page once, and gone again with the next read that works.

const T = Date.UTC(2026, 10, 2, 9);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T);
});
afterEach(() => vi.useRealTimers());

describe('the site’s reads', () => {
  it('record what Jira refused, and the next that works resolves it', async () => {
    const h = issueHarness();
    h.jira.searchPriorities.mockRejectedValueOnce(refused(500, 'Jira broke'));
    await h.data.loadFields();
    expect(h.errors.recorded).toEqual([
      expect.objectContaining({
        source: 'sync',
        ref: 'site:priorities',
        message: expect.stringContaining('Jira broke'),
      }),
    ]);
    // Asked again once the failure no longer holds, and it works.
    vi.setSystemTime(T + 2 * 24 * 60 * 60_000);
    await h.site.loadFields(h.jira.client, { force: true });
    expect(h.errors.resolved).toContain('site:priorities');
  });

  it('record nothing offline', async () => {
    const h = issueHarness();
    h.jira.searchPriorities.mockRejectedValueOnce(
      new NetworkError('fetch failed', { cause: null, transient: true }),
    );
    await h.data.loadFields();
    expect(
      h.errors.recorded.filter((e) => e.ref === 'site:priorities'),
    ).toEqual([]);
  });
});
