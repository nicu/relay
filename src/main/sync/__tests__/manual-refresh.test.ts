// @vitest-environment node
import { createErrorLog } from '../../errors/log';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, expect, it, vi } from 'vitest';
import { topics, type Topic } from '../../../shared/data/topics';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { testDatabase } from '../../../test/db';
import { createScope } from '../../account/scope';
import { createCaptureHub } from '../../browser/capture-hub';
import { CommandBus } from '../../core/commands';
import { createInboxData } from '../../data/inbox-data';
import { createSyncStateRepository } from '../../db/sync-state';
import { registerActivity } from '../../features/activity';
import { SyncEngine } from '../engine';
import { issueHarness, refused } from './issue-data-harness';

// A manual refresh reads each thing once (docs/data-layer.md › The cache
// rule): what a topic reads with it, and was read by hand since, counts.
const WEEKS = ['2026-11-09', '2026-11-16'];
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function setup() {
  const harness = issueHarness();
  const { db, settings, stores, data, jira } = harness;
  settings.set('jira.account', { id: 'me', name: 'Me' } as never);
  const inbox = createInboxData({
    db,
    settings,
    stores,
    captures: createCaptureHub(join(tmpdir(), 'relay-no-captures')),
    errors: createErrorLog(db),
    commands: {} as never,
    client: () => jira.client,
    data,
    outbox: {} as never,
    files: {} as never,
    preferences: () => DEFAULT_PREFERENCES,
    onItems: () => undefined,
  });
  vi.spyOn(inbox.rulesService, 'checkedWeeks').mockReturnValue(WEEKS);
  registerActivity(
    {
      commands: new CommandBus(),
      stores,
      settings,
      db,
      scope: createScope(),
    } as never,
    { client: () => jira.client } as never,
    data,
  );
  const reads = new Map<Topic, number>();
  // Counted as they reach Jira: these answer before Inbox and Activity do.
  data.sync.registerFamily('worklogs:', (topic) => async () => {
    reads.set(topic, (reads.get(topic) ?? 0) + 1);
    await wait(5);
  });
  jira.answers.search = async (jql) => {
    const mine = jql.startsWith('assignee = currentUser() AND');
    if (mine) {
      const topic = topics.list('assigned');
      reads.set(topic, (reads.get(topic) ?? 0) + 1);
    }
    await wait(mine ? 5 : 25);
    return [];
  };
  return { ...harness, reads };
}

// The families registered first win: the weeks are counted by a stand-in.
vi.mock('../topics/worklogs', async (original) => ({
  ...(await original<object>()),
  registerWorklogTopics: () => undefined,
}));

const shown = [
  topics.list('assigned'),
  ...WEEKS.map((week) => topics.worklogs(week)),
];
const once = new Map(shown.map((topic) => [topic, 1]));

describe('a manual refresh', () => {
  it('⌘R with Inbox shown reads My work and each week once', async () => {
    const { data, reads } = setup();
    await Promise.all(
      [...shown, topics.inbox()].map((topic) =>
        data.sync.refresh(topic, { force: true }),
      ),
    );
    expect(reads).toEqual(once);
  });

  it('whichever is asked first', async () => {
    const { data, reads } = setup();
    await Promise.all(
      [topics.inbox(), ...shown].map((topic) =>
        data.sync.refresh(topic, { force: true }),
      ),
    );
    expect(reads).toEqual(once);
  });

  it('Refresh Everything does too', async () => {
    const { data, reads } = setup();
    for (const week of WEEKS) await data.sync.read(topics.worklogs(week));
    reads.clear();
    await data.sync.refreshAll({ force: true });
    expect(reads).toEqual(once);
  });

  it('⌘R with Activity shown reads each week once', async () => {
    const { data, reads } = setup();
    const activity = topics.activity();
    await data.sync.refresh(activity, { force: true });
    reads.clear();
    await Promise.all(
      [...WEEKS.map((week) => topics.worklogs(week)), activity].map((topic) =>
        data.sync.refresh(topic, { force: true }),
      ),
    );
    for (const [topic, count] of reads) expect(count, topic).toBe(1);
  });

  it('Inbox alone still reads them', async () => {
    const { data, reads } = setup();
    await data.sync.refresh(topics.inbox(), { force: true });
    expect(reads).toEqual(once);
  });
});

describe('what a topic reads with it', () => {
  const part = 'test:part' as Topic;
  const whole = 'test:whole' as Topic;

  function engine() {
    const sync = new SyncEngine(
      createSyncStateRepository(testDatabase()),
      () => false,
      {
        online: () => true,
        announceChanged: () => undefined,
        announceStatus: () => undefined,
      },
    );
    const read = vi.fn(async (): Promise<void> => undefined);
    let finish = () => undefined as void;
    sync.register(part, read);
    sync.register(whole, async (_stale, _forced, alongside) => {
      await new Promise<void>((resolve) => (finish = resolve));
      await alongside(part);
    });
    return { sync, read, finish: () => finish() };
  }

  it('counts one read by hand since it was asked', async () => {
    const { sync, read, finish } = engine();
    const all = sync.refresh(whole, { force: true });
    await sync.refresh(part, { force: true });
    finish();
    await all;
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('not one read by hand before', async () => {
    const { sync, read, finish } = engine();
    await sync.refresh(part, { force: true });
    const all = sync.refresh(whole, { force: true });
    finish();
    await all;
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('not one read by itself, whose cache held', async () => {
    const { sync, read, finish } = engine();
    const all = sync.refresh(whole, { force: true });
    await sync.refresh(part);
    finish();
    await all;
    expect(read).toHaveBeenCalledTimes(2);
  });

  it('tries one that failed by hand no second time', async () => {
    const { sync, read, finish } = engine();
    read.mockRejectedValueOnce(refused(500, 'Down'));
    const all = sync.refresh(whole, { force: true });
    await sync.refresh(part, { force: true });
    finish();
    await all;
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('counts it when the refresh waited behind a read under way', async () => {
    const { sync, read, finish } = engine();
    const first = sync.refresh(whole);
    const all = sync.refresh(whole, { force: true });
    await sync.refresh(part, { force: true });
    finish();
    await first;
    await wait(0);
    finish();
    await all;
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('by itself, asks only for what’s stale', async () => {
    const { sync, read, finish } = engine();
    await sync.refresh(part);
    const all = sync.refresh(whole);
    finish();
    await all;
    expect(read).toHaveBeenCalledTimes(1);
  });
});
