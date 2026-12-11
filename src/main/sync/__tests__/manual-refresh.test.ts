// @vitest-environment node
import { createErrorLog } from '../../errors/log';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it, vi } from 'vitest';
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

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => (resolve = done));
  return { promise, resolve };
}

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
  const watchers = new Set<() => void>();
  const count = (topic: Topic) => {
    reads.set(topic, (reads.get(topic) ?? 0) + 1);
    for (const watcher of watchers) watcher();
  };
  // Counted as they reach Jira. My work and the weeks answer at once; Inbox's
  // and Activity's own searches wait for the gate, so a test says when they
  // answer: after the reads by hand are over, as ⌘R's quick ones are.
  let gate = deferred();
  data.sync.registerFamily('worklogs:', (topic) => async () => count(topic));
  jira.answers.search = async (jql) => {
    if (jql.startsWith('assignee = currentUser() AND')) {
      count(topics.list('assigned'));
      return [];
    }
    await gate.promise;
    return [];
  };
  /** Resolves once each of these has been read and its read is over. */
  const readOver = (expected: readonly Topic[]) =>
    new Promise<void>((resolve) => {
      const watcher = () => {
        if (!expected.every((topic) => reads.has(topic))) return;
        watchers.delete(watcher);
        void Promise.all(
          expected.map((topic) => data.sync.settled(topic)),
        ).then(() => resolve());
      };
      watchers.add(watcher);
      watcher();
    });
  /**
   * Runs `run`, holds Inbox's and Activity's searches until `byHand` are
   * read and over, then lets them answer.
   */
  const byHandFirst = async (
    byHand: readonly Topic[],
    run: () => Promise<unknown>,
  ) => {
    gate = deferred();
    const all = run();
    await readOver(byHand);
    gate.resolve();
    await all;
  };
  const open = () => gate.resolve();
  return { ...harness, reads, byHandFirst, open };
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

afterEach(() => vi.useRealTimers());

describe('a manual refresh', () => {
  it('⌘R with Inbox shown reads My work and each week once', async () => {
    const { data, reads, byHandFirst } = setup();
    await byHandFirst(shown, () =>
      Promise.all(
        [...shown, topics.inbox()].map((topic) =>
          data.sync.refresh(topic, { force: true }),
        ),
      ),
    );
    expect(reads).toEqual(once);
  });

  it('whichever is asked first', async () => {
    const { data, reads, byHandFirst } = setup();
    await byHandFirst(shown, () =>
      Promise.all(
        [topics.inbox(), ...shown].map((topic) =>
          data.sync.refresh(topic, { force: true }),
        ),
      ),
    );
    expect(reads).toEqual(once);
  });

  it('Refresh Everything does too', async () => {
    const { data, reads, byHandFirst } = setup();
    for (const week of WEEKS) await data.sync.read(topics.worklogs(week));
    reads.clear();
    // The weeks are read by hand (recently read); My work maybe only with Inbox.
    const weeks = WEEKS.map((week) => topics.worklogs(week));
    await byHandFirst(weeks, () => data.sync.refreshAll({ force: true }));
    expect(reads).toEqual(once);
  });

  it('⌘R with Activity shown reads each week once', async () => {
    // A Wednesday in the second week: Activity's later reads take this week
    // and last, the weeks shown.
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 10, 18, 12) });
    const { data, reads, byHandFirst, open } = setup();
    const activity = topics.activity();
    const weeks = WEEKS.map((week) => topics.worklogs(week));
    open();
    await data.sync.refresh(activity, { force: true });
    reads.clear();
    await byHandFirst(weeks, () =>
      Promise.all(
        [...weeks, activity].map((topic) =>
          data.sync.refresh(topic, { force: true }),
        ),
      ),
    );
    expect(reads).toEqual(new Map(weeks.map((topic) => [topic, 1])));
  });

  it('Inbox alone still reads them', async () => {
    const { data, reads, open } = setup();
    open();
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
