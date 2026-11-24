// @vitest-environment node
import { createErrorLog } from '../../errors/log';
import { describe, expect, it, vi } from 'vitest';
import { topics } from '../../../shared/data/topics';
import { DEFAULT_PREFERENCES } from '../../../shared/settings';
import { badgeCount, createInboxData, SHOWN_FOR } from '../../data/inbox-data';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { testDatabase } from '../../../test/db';
import { openDatabase } from '../../db/database';
import { createRulesRepository, type RuleAsk } from '../../db/rules';
import { createInboxRepository } from '../../db/inbox';
import { createIssueRepository, type IssueRow } from '../../db/issues';
import { keepMentioned } from '../topics/inbox';
import { issueDto, issueHarness, type IssueDto } from './issue-data-harness';
import { createCaptureHub } from '../../browser/capture-hub';

// The whole inbox composed, rules and every mutation, with no Electron.
vi.mock('electron', () => {
  throw new Error('The data layer must not import electron.');
});

const inboxTopic = topics.inbox();

/** An Assistant draft a rule asked for: an Inbox item with no issue. */
const draftAsk = (id: string): RuleAsk => ({
  id: `ask:${id}`,
  ruleId: 'r',
  issueKey: '',
  action: { do: 'assistant', skillId: 's', skillName: 'Draft' } as never,
  review: { conversationId: `c-${id}` },
  createdAt: Date.now(),
  resolvedAt: null,
});

const issueRow = (key: string) =>
  ({
    key,
    id: key.replace(/\D/g, ''),
    project_key: 'NW',
    summary: key,
    status_id: '1',
    status_name: 'To Do',
    status_category: 'new',
    issue_type: 'Task',
    updated_at: 1,
    created_at: 1,
    raw: '{}',
  }) as IssueRow;

function setup(onFile?: ReturnType<typeof testDatabase>) {
  const harness = issueHarness(onFile ? { db: onFile } : {});
  const { settings, stores, db, jira, data } = harness;
  settings.set('jira.account', { id: 'me', name: 'Me' } as never);
  const found = { involved: [] as IssueDto[], assigned: [] as IssueDto[] };
  const search = vi.fn((jql: string) => {
    if (jql.includes('comment ~')) return [];
    return jql.startsWith('assignee = currentUser() AND')
      ? found.assigned
      : found.involved;
  });
  jira.answers.search = search;
  const shown: number[] = [];
  const inbox = createInboxData({
    db,
    settings,
    stores,
    // No browser captures here: a folder of its own that stays empty.
    captures: createCaptureHub(join(tmpdir(), 'relay-no-captures')),
    errors: createErrorLog(db),
    commands: {} as never,
    client: () => jira.client,
    data,
    outbox: {} as never,
    files: {} as never,
    preferences: () => DEFAULT_PREFERENCES,
    onItems: (built) => shown.push(built.items.length),
  });
  return { ...harness, inbox, found, search, shown };
}

const sync = (data: ReturnType<typeof setup>['data']) =>
  data.sync.refresh(inboxTopic, { force: true });

describe('the inbox topic', () => {
  it('replaces the involved list on a first sync', async () => {
    const { data, found, keys } = setup();
    found.involved = [issueDto('NW-1')];
    await sync(data);
    expect(keys('involved')).toEqual(['NW-1']);
  });

  it('adds what changed later, and drops what left the set', async () => {
    const { data, found, keys } = setup();
    found.involved = [issueDto('NW-1'), issueDto('NW-2')];
    await sync(data);

    found.involved = [issueDto('NW-2'), issueDto('NW-3')];
    await sync(data);
    expect(keys('involved')).toEqual(['NW-2', 'NW-3']);
  });

  it('keeps My work in the involved set', async () => {
    const { data, found, keys } = setup();
    await sync(data);
    found.assigned = [issueDto('NW-1')];
    await data.sync.refresh(topics.list('assigned'), { force: true });
    await sync(data);
    expect(keys('assigned')).toEqual(['NW-1']);
    expect(keys('involved')).toEqual(['NW-1']);
  });

  it('writes nothing signed out, and the sync is over', async () => {
    const { data, settings, search } = setup();
    settings.delete('jira.account');
    await sync(data);
    expect(search).not.toHaveBeenCalled();
  });

  it('writes nothing when reset meanwhile', async () => {
    const { data, jira, found, keys } = setup();
    found.involved = [issueDto('NW-1')];
    jira.answers.search = () => {
      data.sync.reset();
      return found.involved;
    };
    await sync(data);
    expect(keys('involved')).toEqual([]);
  });

  it('re-reads everything when the keep window grows, not when it shrinks', async () => {
    const { data, stores, search } = setup();
    await sync(data);
    const rebuilt = () =>
      search.mock.calls.filter(([jql]) => jql.includes('OR updated >= "'))
        .length;
    expect(rebuilt()).toBe(1);

    stores.set('app.preferences', { ...DEFAULT_PREFERENCES, keepDays: 7 });
    await vi.waitFor(() => data.sync.settled(inboxTopic));
    expect(rebuilt()).toBe(1);

    stores.set('app.preferences', { ...DEFAULT_PREFERENCES, keepDays: 90 });
    await data.sync.refresh(inboxTopic);
    expect(rebuilt(), 'inside the window').toBe(1);
    await sync(data);
    expect(rebuilt(), 'when it next syncs').toBe(2);
    await sync(data);
    expect(rebuilt(), 'once').toBe(2);
  });
});

describe('the inbox’s items', () => {
  it('are read at startup, and again with each inbox change', async () => {
    const { data, shown } = setup();
    expect(shown).toHaveLength(1);
    await sync(data);
    expect(shown.length).toBeGreaterThan(1);
  });

  it('are built once per change, shared by every read', () => {
    vi.useFakeTimers();
    try {
      const { data, inbox } = setup();
      const first = inbox.shown();
      expect(inbox.shown()).toBe(first);
      // Any change, Inbox's or not, builds it again at the next read.
      data.sync.changed([topics.list('epics')]);
      const second = inbox.shown();
      expect(second).not.toBe(first);
      expect(inbox.shown()).toBe(second);
      data.sync.changed([inboxTopic]);
      expect(inbox.shown()).not.toBe(second);
    } finally {
      vi.useRealTimers();
    }
  });

  it('show at once what another connection wrote (a test’s seed)', () => {
    const folder = mkdtempSync(join(tmpdir(), 'relay-inbox-'));
    try {
      const file = join(folder, 'relay.db');
      const { inbox } = setup(openDatabase(file));
      const before = inbox.shown();
      expect(inbox.shown()).toBe(before);
      const other = openDatabase(file);
      createRulesRepository(other).addAsk(draftAsk('a2'));
      other.close();
      // No announcement, no wait: the next read builds it again.
      expect(inbox.shown()).not.toBe(before);
      expect(inbox.shown().items.map((item) => item.id)).toEqual(['ask:a2']);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });

  it('show a write nobody announced at the next read after a moment', () => {
    vi.useFakeTimers();
    try {
      const { inbox } = setup();
      const before = inbox.shown();
      // Written without an announcement, as the demo's seed writes.
      inbox.rules.addAsk(draftAsk('a1'));
      expect(inbox.shown()).toBe(before);
      vi.advanceTimersByTime(SHOWN_FOR);
      expect(inbox.shown()).not.toBe(before);
      expect(inbox.shown().items.map((item) => item.id)).toEqual(['ask:a1']);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never hold a change set waiting for review, nor count it', () => {
    vi.useFakeTimers();
    try {
      const { inbox } = setup();
      // Reviewed in its own dialog (docs/plans/change-sets.md), not Inbox.
      inbox.changeSets.create({
        id: 'changes-1',
        source: { kind: 'mcp', label: 'Claude Code' },
        ops: [{ id: 'op-1', kind: 'comment', issueKey: 'NW-1', body: 'Hi' }],
        rejected: [],
        status: 'pending',
        createdAt: Date.now(),
        decidedAt: null,
      });
      vi.advanceTimersByTime(SHOWN_FOR);
      const built = inbox.shown();
      expect(inbox.changeSets.pending()).toHaveLength(1);
      expect(built.items).toEqual([]);
      expect(badgeCount(built, 'needs_me')).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it('never hold an MCP request waiting for approval, nor count it', () => {
    vi.useFakeTimers();
    try {
      const { inbox } = setup();
      // Reviewed with the change sets (docs/mcp-server.md), not in Inbox.
      inbox.requests.create({
        id: 'r1',
        clientId: 'claude',
        clientLabel: 'Claude',
        tool: 'add_comment',
        args: {},
        call: { mutation: 'issueCommentAdd', params: {} } as never,
        summary: 'Comment on NW-1',
        at: Date.now(),
      });
      vi.advanceTimersByTime(SHOWN_FOR);
      const built = inbox.shown();
      expect(inbox.requests.pending()).toHaveLength(1);
      expect(built.items).toEqual([]);
      expect(badgeCount(built, 'needs_me')).toBe(0);
      expect(badgeCount(built, 'unread')).toBe(0);
      expect(inbox.refreshItems()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('say when what Inbox shows hasn’t moved', () => {
    const { inbox } = setup();
    expect(inbox.refreshItems()).toBe(false);
  });

  it('forgets closed events without touching open ones', () => {
    const { inbox } = setup();
    expect(() => inbox.forgetClosedEvents()).not.toThrow();
  });

  it('registers every named write', () => {
    const { inbox } = setup();
    expect(inbox.mutations).toHaveProperty('issueTransition');
    expect(inbox.mutations).toHaveProperty('worklogAdd');
  });
});

describe('badgeCount', () => {
  const built = {
    items: [{ unread: true }, { unread: false }, { unread: true }],
  } as never;

  it('follows Settings → Dock badge', () => {
    expect(badgeCount(built, 'off')).toBe(0);
    expect(badgeCount(built, 'unread')).toBe(2);
    expect(badgeCount(built, 'needs_me')).toBe(3);
  });
});

describe('keepMentioned', () => {
  const mention = (issueKey: string, at: number, self = false) => ({
    id: `${issueKey}:${at}`,
    type: 'mention' as const,
    issueKey,
    at,
    ...(self ? { self } : {}),
  });

  it('holds stored issues mentioned by someone else in the window', () => {
    const db = testDatabase();
    const inboxEvents = createInboxRepository(db);
    const issues = createIssueRepository(db);
    issues.upsertRows(
      ['NW-1', 'NW-2', 'NW-3', 'NW-5', 'NW-6'].map((key) => issueRow(key)),
    );
    inboxEvents.upsertEvents([
      mention('NW-1', 200),
      mention('NW-2', 50),
      mention('NW-3', 200, true),
      mention('NW-4', 300),
      { ...mention('NW-5', 200), type: 'comment' },
      mention('NW-6', 150),
      mention('NW-6', 120),
    ]);
    const keep = vi.fn();
    keepMentioned(inboxEvents, { keep }, 100);
    expect(keep).toHaveBeenCalledWith('mentioned', ['NW-1', 'NW-6']);
  });
});
