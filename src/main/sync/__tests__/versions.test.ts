// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { testDatabase } from '../../../test/db';
import { createSettings } from '../../db/settings';
import { fakeJira, issueHarness, refused } from './issue-data-harness';

const T = new Date(2026, 10, 22, 12).getTime();
const MINUTE = 60_000;
const PROJECTS = ['A', 'B', 'C', 'D', 'E', 'F'];

function setup() {
  const jira = fakeJira();
  let running = 0;
  let most = 0;
  const failing = new Map<string, number>();
  const read = vi.fn(async ({ projectIdOrKey }: { projectIdOrKey: string }) => {
    running++;
    most = Math.max(most, running);
    await new Promise((resolve) => setTimeout(resolve, 2));
    running--;
    const status = failing.get(projectIdOrKey);
    if (status) throw refused(status, 'Jira said no.');
    return [];
  });
  Object.assign(jira.client, {
    projectVersions: { getProjectVersions: read },
  });
  const db = testDatabase();
  createSettings(db).set('jira.projects', { keys: PROJECTS, readAt: T });
  const { data, stores } = issueHarness({ jira, db });
  const refresh = (force = false) =>
    data.sync.refresh(topics.releases(), { force });
  const readsOf = (project: string) =>
    read.mock.calls.filter(([asked]) => asked.projectIdOrKey === project)
      .length;
  return {
    jira,
    refresh,
    read,
    readsOf,
    failing,
    stores,
    sync: data.sync,
    most: () => most,
  };
}

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: T }));
afterEach(() => void vi.useRealTimers());

describe('the projects’ versions', () => {
  it('are read two at a time', async () => {
    const { refresh, most } = setup();
    await refresh();
    expect(most()).toBe(2);
  });

  it('are read at most hourly, unless asked for', async () => {
    const { refresh, read } = setup();
    await refresh();
    vi.setSystemTime(T + 30 * MINUTE);
    await refresh();
    expect(read).toHaveBeenCalledTimes(6);
    await refresh(true);
    expect(read).toHaveBeenCalledTimes(12);
    vi.setSystemTime(T + 91 * MINUTE);
    await refresh();
    expect(read).toHaveBeenCalledTimes(18);
  });

  it('say when one failed, and don’t ask again every sync', async () => {
    const { refresh, read, failing, sync } = setup();
    failing.set('B', 500);
    await refresh();
    expect(sync.failed()).toEqual([topics.releases()]);
    expect(read).toHaveBeenCalledTimes(6);
    vi.setSystemTime(T + 4 * MINUTE);
    await refresh();
    expect(read).toHaveBeenCalledTimes(6);
    // A failure holds Sync every, not the hour: that project alone.
    vi.setSystemTime(T + 5 * MINUTE);
    await refresh();
    expect(read).toHaveBeenCalledTimes(7);
  });

  it('stay hourly when a project that just appeared is read alone', async () => {
    const { refresh, readsOf, stores, sync, jira } = setup();
    // The lists its appearing reads read the site's projects, which say so.
    jira.answers.projects = [...PROJECTS, 'G'].map((key) => ({
      key,
      name: key,
    }));
    await refresh();
    vi.setSystemTime(T + 55 * MINUTE);
    stores.set('jira.projects', [...PROJECTS, 'G']);
    await sync.settled(topics.releases());
    expect([readsOf('A'), readsOf('G')]).toEqual([1, 1]);

    vi.setSystemTime(T + 60 * MINUTE);
    await refresh();
    expect([readsOf('A'), readsOf('G')]).toEqual([2, 1]);
    // And the new one by its own hour.
    vi.setSystemTime(T + 115 * MINUTE);
    await refresh();
    expect([readsOf('A'), readsOf('G')]).toEqual([2, 2]);
  });

  it('stay hourly when a failed one succeeds late in the hour', async () => {
    const { refresh, readsOf, failing } = setup();
    failing.set('B', 500);
    await refresh();
    failing.clear();
    vi.setSystemTime(T + 55 * MINUTE);
    await refresh();
    expect([readsOf('A'), readsOf('B')]).toEqual([1, 2]);

    vi.setSystemTime(T + 60 * MINUTE);
    await refresh();
    expect([readsOf('A'), readsOf('B')]).toEqual([2, 2]);
  });

  it('pass over a project whose versions aren’t the user’s to see', async () => {
    const { refresh, failing, sync } = setup();
    failing.set('B', 404);
    await refresh();
    expect(sync.failed()).toEqual([]);
  });
});
