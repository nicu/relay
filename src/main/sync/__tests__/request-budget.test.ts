// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { testDatabase } from '../../../test/db';
import { createSettings } from '../../db/settings';
import { createTokenClient } from '../../jira/api-token';
import { fakeJira, issueHarness } from './issue-data-harness';

// An hour of background syncs on a site like the one that was rate limited:
// 21 projects, seven releases on the Releases page. Every request counted.
const T = new Date(2026, 10, 22, 12).getTime();
const PROJECTS = Array.from({ length: 21 }, (_, i) => `P${i}`);
const version = (name: string, released: boolean, releaseDate?: string) => ({
  id: name.replace(/\W/g, ''),
  name,
  released,
  archived: false,
  ...(releaseDate && { releaseDate }),
});
const VERSIONS = [
  version('BE - 2.85.0', true, '2026-08-20'),
  version('FE - 2.84.0', true, '2026-08-13'),
  version('BE - 3.8.3', false, '2026-11-20'),
  version('BE - 3.8.4', false, '2026-11-27'),
  version('FE - 3.8.3', false, '2026-11-20'),
  version('ADMINUI - 2.77.0', false),
  version('ONE/FRONTEND - 2.58.0', false),
];

async function anHour({ pageOpen }: { pageOpen: boolean }) {
  const asked = { versions: 0, releaseLists: 0 };
  vi.stubGlobal('fetch', async (url: string, init?: RequestInit) => {
    const { pathname, search } = new URL(url);
    let body: unknown = [];
    if (pathname.endsWith('/versions')) {
      asked.versions++;
      body = VERSIONS;
    } else if (pathname.endsWith('/search/jql')) {
      const jql =
        new URLSearchParams(search).get('jql') ??
        (JSON.parse(String(init?.body ?? '{}')) as { jql?: string }).jql ??
        '';
      // Not the other searches, which only ask for the field.
      if (/fixVersion/i.test(jql)) asked.releaseLists++;
      body = { issues: [], isLast: true };
    }
    return new Response(JSON.stringify(body), {
      headers: { 'content-type': 'application/json' },
    });
  });
  const db = testDatabase();
  createSettings(db).set('jira.projects', {
    keys: PROJECTS,
    readAt: T,
    projects: [],
  });
  const client = createTokenClient({
    siteUrl: 'https://demo.atlassian.net',
    email: 'me@example.com',
    apiToken: 'test-token',
  });
  const { data } = issueHarness({ db, jira: { ...fakeJira(), client } });
  await data.sync.refresh(topics.releases());
  for (let minute = 0; minute < 60; minute += 5) {
    vi.setSystemTime(T + minute * 60_000);
    if (pageOpen) await data.sync.read(topics.list('releases'));
    await data.sync.refreshAll();
  }
  return asked;
}

beforeEach(() => void vi.useFakeTimers({ toFake: ['Date'], now: T }));
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('an hour of background syncs', () => {
  it('reads each project’s versions once, and no release’s list', async () => {
    expect(await anHour({ pageOpen: false })).toEqual({
      versions: 21,
      releaseLists: 0,
    });
  });

  it('reads the releases’ lists while their page is open', async () => {
    expect(await anHour({ pageOpen: true })).toEqual({
      versions: 21,
      releaseLists: 7 * 12,
    });
  });
});
