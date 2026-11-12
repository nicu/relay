// @vitest-environment node
import { NetworkError } from 'jira.js/core';
import { describe, expect, it } from 'vitest';
import { testDatabase } from '../../../../test/db';
import { createKnowledgeRepository } from '../../../db/knowledge';
import { createSyncStateRepository } from '../../../db/sync-state';
import type { JiraClient } from '../../../jira';
import {
  createJiraKnowledgeSource,
  JiraKnowledgeOffline,
  syncStateCursors,
  type KnowledgeProgress,
} from '../jira';

const SOFIA = { accountId: 'acc-sofia', displayName: 'Sofia Reyes' };

const adf = (text: string) => ({
  type: 'doc',
  version: 1,
  content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
});

interface FakeComment {
  id: string;
  body: unknown;
  created: string;
  updated: string;
}
interface FakeHistory {
  id: string;
  created: string;
  items: { field: string; fromString: string | null; toString: string }[];
}
interface FakeIssue {
  key: string;
  summary: string;
  updated: number;
  comments: FakeComment[];
  histories: FakeHistory[];
}

const iso = (at: number) => new Date(at).toISOString();
const START = Date.parse('2026-06-01T09:00:00Z');
const HOUR = 3_600_000;

/** `updated >= "YYYY/MM/DD HH:mm"` as Jira reads it: local time. */
function since(jql: string) {
  const date = /updated >= "(\d{4})\/(\d{2})\/(\d{2}) (\d{2}):(\d{2})"/.exec(
    jql,
  );
  if (!date) return -Infinity;
  const [, y, mo, d, h, mi] = date.map(Number);
  return new Date(y, mo - 1, d, h, mi).getTime();
}

/** Jira at the edge: one project's versions, components, issues. */
function fakeJira() {
  const state = {
    issues: [] as FakeIssue[],
    /** Comments and changelog entries a search brings inline. */
    inline: 20,
    versions: [
      { id: '1', name: '2.3.2', released: true, releaseDate: '2026-07-15' },
      { id: '2', name: '2.5.0', released: false, archived: false },
      { id: '3', name: '1.0', released: true, archived: true },
    ] as Record<string, unknown>[],
    components: [{ id: '9', name: 'Checkout', lead: SOFIA }] as Record<
      string,
      unknown
    >[],
    /** Fails the next request for this issue's comments. */
    failComments: null as string | null,
  };
  const jqls: string[] = [];
  const requests: string[] = [];
  const issueOf = (key: string) =>
    state.issues.find((issue) => issue.key === key)!;
  const found = (jql: string) =>
    state.issues
      .filter((issue) => issue.updated >= since(jql))
      .sort((a, b) => a.updated - b.updated || a.key.localeCompare(b.key));

  const client = {
    issueSearch: {
      countIssues: async ({ jql }: { jql: string }) => ({
        count: found(jql).length,
      }),
      searchIssues: async ({
        jql,
        nextPageToken,
        maxResults = 50,
      }: {
        jql: string;
        nextPageToken?: string;
        maxResults?: number;
      }) => {
        jqls.push(jql);
        const all = found(jql);
        const start = Number(nextPageToken ?? 0);
        const more = start + maxResults < all.length;
        return {
          issues: all.slice(start, start + maxResults).map((issue) => ({
            id: issue.key.replace(/\D/g, ''),
            key: issue.key,
            fields: {
              summary: issue.summary,
              issuetype: { name: 'Story' },
              status: { name: 'To Do', statusCategory: { key: 'new' } },
              resolution: null,
              fixVersions: [],
              components: [],
              labels: [],
              project: { key: 'PAY' },
              reporter: SOFIA,
              updated: iso(issue.updated),
              description: adf(`${issue.summary}.`),
              comment: {
                startAt: 0,
                total: issue.comments.length,
                comments: issue.comments
                  .slice(0, state.inline)
                  .map((one) => ({ ...one, author: SOFIA })),
              },
            },
            changelog: {
              startAt: 0,
              total: issue.histories.length,
              histories: issue.histories
                .slice(0, state.inline)
                .map((one) => ({ ...one, author: SOFIA })),
            },
          })),
          isLast: !more,
          ...(more ? { nextPageToken: String(start + maxResults) } : {}),
        };
      },
    },
    issueComments: {
      getComments: async ({
        issueIdOrKey,
        startAt = 0,
        maxResults = 50,
      }: {
        issueIdOrKey: string;
        startAt?: number;
        maxResults?: number;
      }) => {
        requests.push(`comments ${issueIdOrKey} ${startAt}`);
        if (state.failComments === issueIdOrKey) {
          state.failComments = null;
          throw new NetworkError('Request failed: ECONNRESET', {
            cause: null,
            transient: true,
          });
        }
        const all = issueOf(issueIdOrKey).comments;
        return {
          startAt,
          total: all.length,
          comments: all
            .slice(startAt, startAt + Math.min(maxResults, 2))
            .map((one) => ({ ...one, author: SOFIA })),
        };
      },
    },
    issues: {
      getChangeLogs: async ({
        issueIdOrKey,
        startAt = 0,
      }: {
        issueIdOrKey: string;
        startAt?: number;
      }) => {
        requests.push(`changelog ${issueIdOrKey} ${startAt}`);
        const all = issueOf(issueIdOrKey).histories;
        const values = all.slice(startAt, startAt + 2);
        return {
          startAt,
          total: all.length,
          isLast: startAt + values.length >= all.length,
          values: values.map((one) => ({ ...one, author: SOFIA })),
        };
      },
    },
    projectVersions: { getProjectVersions: async () => state.versions },
    projectComponents: { getProjectComponents: async () => state.components },
  } as unknown as JiraClient;
  return { client, state, jqls, requests };
}

const issue = (n: number, fields: Partial<FakeIssue> = {}): FakeIssue => ({
  key: `PAY-${n}`,
  summary: `Issue ${n}`,
  updated: START + n * HOUR,
  comments: [],
  histories: [],
  ...fields,
});

function setup() {
  const db = testDatabase();
  const log = createKnowledgeRepository(db);
  const syncState = createSyncStateRepository(db);
  const jira = fakeJira();
  const net = { online: true };
  let clock = START;
  const source = createJiraKnowledgeSource({
    client: () => jira.client,
    online: () => net.online,
    log,
    cursors: syncStateCursors(syncState),
    now: () => clock++,
  });
  const progress: KnowledgeProgress[] = [];
  const sync = () =>
    source.sync({
      projects: ['PAY'],
      onProgress: (one) => progress.push(one),
    });
  const ids = () =>
    log
      .latestItems()
      .map((item) => item.id)
      .sort();
  return { db, log, syncState, jira, net, source, sync, progress, ids };
}

describe('the Jira knowledge source', () => {
  it('reads versions, components and every issue on its first run', async () => {
    const { jira, sync, ids, log, progress, syncState } = setup();
    jira.state.issues = [
      issue(7, {
        comments: [
          {
            id: '10012',
            body: adf('Mastercard too.'),
            created: iso(START),
            updated: iso(START),
          },
        ],
        histories: [
          {
            id: '200',
            created: iso(START + HOUR),
            items: [
              { field: 'status', fromString: 'To Do', toString: 'Done' },
              { field: 'Rank', fromString: null, toString: 'Ranked higher' },
            ],
          },
        ],
      }),
      issue(8),
    ];

    expect(await sync()).toEqual({ appended: 8 });
    expect(ids()).toEqual([
      'jira:PAY-7',
      'jira:PAY-7#changelog',
      'jira:PAY-7#comment/10012',
      'jira:PAY-8',
      'jira:component/PAY/Checkout',
      'jira:version/PAY/1.0',
      'jira:version/PAY/2.3.2',
      'jira:version/PAY/2.5.0',
    ]);
    expect(jira.jqls).toEqual([
      'project = "PAY" ORDER BY updated ASC, key ASC',
    ]);
    const versions = log
      .latestItems()
      .filter((item) => item.kind === 'jira.version')
      .map((item) => [item.content, item.occurredAt]);
    expect(versions).toContainEqual([
      { project: 'PAY', name: '1.0', releaseDate: null, released: true },
      0,
    ]);
    expect(versions).toContainEqual([
      {
        project: 'PAY',
        name: '2.3.2',
        releaseDate: '2026-07-15',
        released: true,
      },
      Date.parse('2026-07-15T00:00:00Z'),
    ]);
    expect(log.itemVersions('jira:PAY-7#changelog')[0].item).toMatchObject({
      content: { entries: [{ field: 'status', from: 'To Do', to: 'Done' }] },
    });
    expect(progress.at(-1)).toEqual({
      label: 'Reading PAY · 2 of 2 issues',
      done: 2,
      total: 2,
    });
    expect(JSON.parse(syncState.cursor('knowledge') ?? '')).toEqual({
      'jira:PAY': START + 8 * HOUR,
    });
  });

  it('reads only what changed since its cursor, and appends only new versions', async () => {
    const { jira, sync, log } = setup();
    jira.state.issues = [issue(1), issue(2)];
    await sync();

    expect(await sync()).toEqual({ appended: 0 });
    expect(jira.jqls[1]).toMatch(
      /^project = "PAY" AND updated >= "\d{4}\/\d{2}\/\d{2} \d{2}:\d{2}" ORDER BY updated ASC, key ASC$/,
    );
    // A day early: JQL dates are in the profile's time zone.
    expect(since(jira.jqls[1])).toBeLessThanOrEqual(
      START + 2 * HOUR - 86_400_000,
    );

    jira.state.issues[0] = issue(1, {
      summary: 'Renamed',
      updated: START + 30 * 86_400_000,
    });
    jira.state.versions[1] = { ...jira.state.versions[1], released: true };
    expect(await sync()).toEqual({ appended: 2 });
    // New versions; the log keeps the latest only.
    expect(log.itemVersions('jira:PAY-1')).toMatchObject([
      { version: 2, item: { content: { summary: 'Renamed' } } },
    ]);
    expect(
      log.itemVersions('jira:version/PAY/2.5.0').map((one) => one.version),
    ).toEqual([2]);

    // Past the overlap, an unchanged issue isn't read again.
    expect(await sync()).toEqual({ appended: 0 });
    expect(since(jira.jqls[3])).toBeGreaterThan(START + 2 * HOUR);
  });

  it('makes a new version of an edited comment', async () => {
    const { jira, sync, log } = setup();
    const first = {
      id: '10012',
      body: adf('Email the receipt.'),
      created: iso(START),
      updated: iso(START),
    };
    jira.state.issues = [issue(7, { comments: [first] })];
    await sync();

    jira.state.issues[0] = issue(7, {
      updated: START + 10 * HOUR,
      comments: [
        {
          ...first,
          body: adf('Email the policy too.'),
          updated: iso(START + 10 * HOUR),
        },
      ],
    });
    await sync();

    const versions = log.itemVersions('jira:PAY-7#comment/10012');
    expect(versions.map((one) => [one.version, one.item.occurredAt])).toEqual([
      [2, START + 10 * HOUR],
    ]);
    expect(versions[0].item.content).toEqual({
      issueKey: 'PAY-7',
      body: adf('Email the policy too.'),
    });
  });

  it('pages the comments and changelog a search truncated', async () => {
    const { jira, sync, log } = setup();
    jira.state.inline = 1;
    jira.state.issues = [
      issue(7, {
        comments: ['1', '2', '3'].map((id) => ({
          id,
          body: adf(`Comment ${id}`),
          created: iso(START + Number(id)),
          updated: iso(START + Number(id)),
        })),
        histories: ['11', '12', '13'].map((id) => ({
          id,
          created: iso(START + Number(id) * HOUR),
          items: [{ field: 'labels', fromString: null, toString: id }],
        })),
      }),
    ];
    await sync();

    expect(jira.requests.sort()).toEqual([
      'changelog PAY-7 0',
      'changelog PAY-7 2',
      'comments PAY-7 0',
      'comments PAY-7 2',
    ]);
    expect(
      log
        .latestItems()
        .filter((item) => item.kind === 'jira.comment')
        .map((item) => item.id),
    ).toEqual([
      'jira:PAY-7#comment/1',
      'jira:PAY-7#comment/2',
      'jira:PAY-7#comment/3',
    ]);
    const changelog = log.itemVersions('jira:PAY-7#changelog')[0].item;
    expect(
      changelog.kind === 'jira.changelog' &&
        changelog.content.entries.map((entry) => entry.to),
    ).toEqual(['11', '12', '13']);
  });

  it('reports progress page by page', async () => {
    const { jira, sync, progress } = setup();
    jira.state.issues = Array.from({ length: 120 }, (_, n) => issue(n + 1));
    await sync();
    expect(progress.map((one) => one.label)).toEqual([
      'Reading PAY · versions',
      'Reading PAY · 0 of 120 issues',
      'Reading PAY · 100 of 120 issues',
      'Reading PAY · 120 of 120 issues',
    ]);
  });

  it('fails at once offline, appending nothing', async () => {
    const { jira, sync, net, ids } = setup();
    jira.state.issues = [issue(1)];
    net.online = false;
    await expect(sync()).rejects.toBeInstanceOf(JiraKnowledgeOffline);
    expect(ids()).toEqual([]);
  });

  it('never appends an issue without its comments when the network drops', async () => {
    const { jira, sync, ids, syncState } = setup();
    jira.state.inline = 0;
    const comments = [
      { id: '5', body: adf('Hi'), created: iso(START), updated: iso(START) },
    ];
    jira.state.issues = [issue(1, { comments }), issue(2, { comments })];
    jira.state.failComments = 'PAY-2';

    const failed = sync();
    await expect(failed).rejects.toBeInstanceOf(JiraKnowledgeOffline);
    await expect(failed).rejects.toThrow(
      'Jira is offline: product knowledge stopped reading PAY.',
    );
    expect(ids().filter((id) => id.startsWith('jira:PAY-'))).toEqual([]);
    expect(syncState.cursor('knowledge')).toBeNull();

    // Back online, it reads them all.
    await sync();
    expect(ids().filter((id) => id.startsWith('jira:PAY-'))).toEqual([
      'jira:PAY-1',
      'jira:PAY-1#comment/5',
      'jira:PAY-2',
      'jira:PAY-2#comment/5',
    ]);
  });

  it('stops when its signal aborts', async () => {
    const { jira, source, ids } = setup();
    jira.state.issues = [issue(1)];
    const controller = new AbortController();
    controller.abort();
    await expect(
      source.sync({ projects: ['PAY'], signal: controller.signal }),
    ).rejects.toThrow();
    expect(ids()).toEqual([]);
  });

  it('keeps other sources’ cursors beside its own', () => {
    const { syncState } = setup();
    syncState.setCursor('knowledge', JSON.stringify({ 'git:relay-web': 'x' }));
    syncStateCursors(syncState).set('jira:PAY', 5);
    expect(JSON.parse(syncState.cursor('knowledge') ?? '')).toEqual({
      'git:relay-web': 'x',
      'jira:PAY': 5,
    });
    expect(syncStateCursors(syncState).get('jira:TRV')).toBeNull();
  });
});
