import { describe, expect, it, vi } from 'vitest';
import type { IssueDetails } from '../../../shared/data/queries';
import { BUILT_IN_RULES } from '../../../shared/rules/builtins';
import { MockChatSummary, MockDetail } from '../../../test/conversations';
import { MockIssue, MockIssueStatus } from '../../../test/mocks/models.mock';
import {
  aboutOfRow,
  contextRule,
  epicProgressRows,
  mentionedEpics,
  mentionedRows,
  newChatContextScope,
  relatedOf,
  scopeTarget,
} from '../assistantContextShape';
import {
  chatPaletteSelection,
  historyEmpty,
  historyNodeLabel,
  historyRow,
  historyTree,
  newestChatId,
  orderedChats,
} from '../assistantPageShape';
import {
  chatPick,
  chatsHeading,
  chatsLabel,
  historyEntries,
  recipesPlaceOf,
  sidebarPlace,
} from '../assistantSidebarShape';
import {
  askLabel,
  composerIssueEntries,
  pickedAbout,
  sendToEntries,
} from '../composerShape';

const NOW = Date.UTC(2026, 9, 5, 12);
const details = (issue: ReturnType<typeof MockIssue>) =>
  ({ issue }) as unknown as IssueDetails;

describe('the sidebar’s chat', () => {
  const side = { side: 'assistant', chats: { 'A-1': 'c2' }, general: null };

  it('prefers a general chat moved here, then the issue’s pick', () => {
    expect(chatPick({ ...side, general: 'g1' } as never, 'A-1')).toEqual({
      conversationId: 'g1',
    });
    expect(chatPick(side as never, 'A-1')).toEqual({ conversationId: 'c2' });
    expect(chatPick(side as never, 'B-2')).toBeNull();
  });

  it('keeps a new chat apart from the issue’s newest', () => {
    const chats = { 'A-1': null };
    expect(chatPick({ ...side, chats } as never, 'A-1')).toEqual({
      conversationId: null,
    });
  });

  it('offers each scope its recipes', () => {
    expect(recipesPlaceOf({ kind: 'issue', key: 'A-1' })).toBe('issue');
    expect(recipesPlaceOf({ kind: 'epic', key: 'A-1' })).toBe('issue');
    expect(recipesPlaceOf({ kind: 'inboxItem', key: 'A-1', itemId: 'i' })).toBe(
      'inbox',
    );
    expect(recipesPlaceOf({ kind: 'rule', key: 'rule:r', ruleId: 'r' })).toBe(
      'general',
    );
  });

  const place = (over = {}) =>
    sidebarPlace({
      detail: null,
      key: 'A-1',
      ruleChat: undefined,
      conversationId: undefined,
      fresh: false,
      subject: undefined,
      ...over,
    });

  it('places a chat on its own issue, whatever the selection', () => {
    const detail = MockDetail([], { issueKey: 'B-2' });
    expect(place({ detail })).toEqual({ issueKey: 'B-2', detail });
  });

  it('places a rule’s first chat on the rule', () => {
    const ruleChat = { kind: 'rule', id: 'r' } as const;
    expect(place({ ruleChat })).toMatchObject({
      issueKey: undefined,
      scope: ruleChat,
    });
  });

  it('places a chat not loaded yet on the selected issue', () => {
    expect(place({ conversationId: 'c9' })).toEqual({
      issueKey: 'A-1',
      detail: null,
      conversationId: 'c9',
      fresh: false,
    });
  });

  it('names what History lists', () => {
    expect(chatsHeading('A-1', undefined)).toBe('Chats on A-1');
    expect(chatsHeading(undefined, 'Stale')).toBe('Chats on “Stale”');
    expect(chatsHeading(undefined, undefined)).toBe('Chats on this rule');
    expect(chatsLabel('A-1', 'Stale')).toBe('Chats for A-1');
    expect(chatsLabel(undefined, 'Stale')).toBe('Chats for “Stale”');
    expect(chatsLabel(undefined, undefined)).toBe('Chats');
  });

  it('checks the chat shown, and ends with New chat', () => {
    const onPick = vi.fn();
    const entries = historyEntries({
      heading: 'Chats on A-1',
      chats: [
        MockChatSummary({ conversation: { id: 'c1', title: '' } }),
        MockChatSummary({ conversation: { id: 'c2', title: 'Second' } }),
      ],
      shownId: 'c2',
      now: NOW,
      markOf: () => undefined,
      onPick,
      onNew: () => undefined,
    });
    expect(entries[1]).toMatchObject({
      label: 'Untitled chat',
      checked: false,
    });
    expect(entries[2]).toMatchObject({ label: 'Second', checked: true });
    expect(entries.at(-1)).toMatchObject({ label: 'New chat' });
    (entries[2] as { run: () => void }).run();
    expect(onPick).toHaveBeenCalledWith('c2');
  });

  it('leaves out the separator with no chats', () => {
    const entries = historyEntries({
      heading: 'h',
      chats: [],
      shownId: undefined,
      now: NOW,
      markOf: () => undefined,
      onPick: () => undefined,
      onNew: () => undefined,
    });
    expect(entries).toHaveLength(2);
  });
});

describe('the history', () => {
  it('leads a row with what kind of chat it is', () => {
    const lead = (over: Parameters<typeof MockChatSummary>[0]) =>
      historyRow(MockChatSummary(over), NOW).lead;
    expect(lead({ group: 'scheduled' })).toEqual({ icon: 'calendar' });
    expect(lead({ group: 'rules' })).toEqual({ icon: 'rule' });
    expect(lead({ group: 'general' })).toEqual({ icon: 'sparkle' });
    expect(lead({ group: 'epics' })).toEqual({
      type: { kind: 'epic', name: 'Epic' },
    });
  });

  it('marks a chat that needs you', () => {
    const row = historyRow(MockChatSummary({ hasDraft: true }), NOW, {});
    expect(row.needsYou).toBe(true);
    expect(historyRow(MockChatSummary(), NOW, {}).needsYou).toBe(false);
  });

  const a = MockChatSummary({ group: 'issues', conversation: { id: 'a' } });
  const b = MockChatSummary({ group: 'general', conversation: { id: 'b' } });
  const c = MockChatSummary({ group: 'issues', conversation: { id: 'c' } });

  it('orders chats by group, as the list shows them', () => {
    expect(
      orderedChats(historyTree([a, b, c])).map((s) => s.conversation.id),
    ).toEqual(['a', 'c', 'b']);
  });

  it('opens on the newest chat, or none', () => {
    expect(newestChatId([b, a])).toBe('b');
    expect(newestChatId([])).toBeNull();
  });

  it('finds a row by its issue’s summary, else its title', () => {
    expect(
      historyNodeLabel({
        kind: 'group',
        group: 'issues',
        title: 'Issues',
        count: 1,
      }),
    ).toBe('Issues');
    expect(
      historyNodeLabel({
        kind: 'chat',
        summary: MockChatSummary({ issueSummary: 'Fix it' }),
      }),
    ).toBe('Fix it');
  });

  it('tells no chats from no matches', () => {
    expect(historyEmpty(false).title).toBe('No chats yet');
    expect(historyEmpty(true).title).toBe('None here');
  });

  it('offers ⌘K an issue’s chat only', () => {
    const chat = MockChatSummary({
      conversation: { issueKey: 'A-1', title: 'T' },
    });
    expect(chatPaletteSelection(chat)).toMatchObject({
      key: 'A-1',
      issueKeys: ['A-1'],
      title: 'T',
    });
    expect(chatPaletteSelection(MockChatSummary())).toBeNull();
    expect(chatPaletteSelection(undefined)).toBeNull();
  });
});

describe('the context column', () => {
  it('opens what a general chat is about, if one thing', () => {
    expect(scopeTarget({ kind: 'epic', key: 'E-1' })).toEqual({
      kind: 'issue',
      key: 'E-1',
    });
    expect(scopeTarget({ kind: 'issues', keys: ['A-1'] })).toEqual({
      kind: 'issue',
      key: 'A-1',
    });
    expect(scopeTarget({ kind: 'issues', keys: ['A', 'B'] })).toBeUndefined();
    expect(scopeTarget({ kind: 'myWork' })).toEqual({ kind: 'myWork' });
    expect(scopeTarget({ kind: 'rule', id: 'r' })).toEqual({
      kind: 'rule',
      id: 'r',
    });
    expect(scopeTarget(undefined)).toBeUndefined();
  });

  it('says when a rule last matched, or that it hasn’t', () => {
    const rule = { ...BUILT_IN_RULES[0], enabled: false };
    expect(contextRule(rule, undefined, NOW)).toMatchObject({
      state: 'Off',
      lastMatched: 'No match in the runs kept',
    });
    expect(contextRule(rule, NOW - 60_000, NOW).lastMatched).toMatch(
      /^Last matched · /,
    );
  });

  it('draws a key Relay doesn’t hold as the key alone', () => {
    const held = MockIssue({ key: 'A-1', summary: 'Held' });
    const rows = mentionedRows(
      ['A-1', 'B-2'],
      new Map([['A-1', details(held)]]),
    );
    expect(rows[0]).toMatchObject({ key: 'A-1', summary: 'Held' });
    expect(rows[1]).toEqual({ key: 'B-2', summary: '', relation: '' });
  });

  it('lists the scope’s own epic first, each once', () => {
    const issue = MockIssue({
      epic: { key: 'E-2', summary: 'Two' },
    } as never);
    const epics = mentionedEpics(
      { kind: 'epic', key: 'E-1' },
      new Map([
        ['A-1', details(issue)],
        ['A-2', details(issue)],
      ]),
    );
    expect(epics.map((e) => e.key)).toEqual(['E-1', 'E-2']);
  });

  it('shows progress once an epic has issues', () => {
    const rows = epicProgressRows(
      [
        { key: 'E-1', summary: 'One' },
        { key: 'E-2', summary: 'Two' },
      ],
      new Map([['E-1', { done: 0.5, total: 4 }]]),
    );
    expect(rows[0]).toMatchObject({ name: 'One', progress: '50%' });
    expect(rows[1].progress).toBe('—');
  });

  it('says nothing’s picked until `#` picks', () => {
    expect(newChatContextScope({ kind: 'myWork' }, true)).toEqual({
      label: 'nothing picked yet',
    });
    expect(newChatContextScope({ kind: 'issue', key: 'A-1' }, true)).toEqual({
      label: 'A-1',
      isKey: true,
    });
    expect(
      newChatContextScope({ kind: 'epic', key: 'E-1' }, true).label,
    ).toContain('This week');
  });

  it('scopes a new chat to a picked row, as `#` would', () => {
    const issue = relatedOf(
      MockIssue({
        key: 'A-1',
        type: 'Task',
        status: MockIssueStatus(),
      } as never),
    );
    expect(aboutOfRow(issue)).toEqual({ kind: 'issue', key: 'A-1' });
    expect(
      aboutOfRow({
        key: 'E-1',
        summary: '',
        type: { kind: 'epic', name: 'Epic' },
      }),
    ).toEqual({ kind: 'epic', key: 'E-1' });
  });
});

describe('the ask box', () => {
  it('names the outside app Ask goes to', () => {
    expect(askLabel(undefined)).toBe('Ask');
    expect(askLabel('Claude Code')).toBe('Ask Claude Code');
  });

  it('checks where Ask sends', () => {
    const choose = vi.fn();
    const entries = sendToEntries('assistant', choose);
    expect(entries[1]).toMatchObject({
      label: 'Relay Assistant',
      checked: true,
    });
    const outside = entries.slice(3);
    expect(outside.length).toBeGreaterThan(0);
    expect(outside.every((e) => 'checked' in e && !e.checked)).toBe(true);
    (entries[1] as { run: () => void }).run();
    expect(choose).toHaveBeenCalledWith('assistant');
  });

  it('reads what a new chat is about', () => {
    expect(pickedAbout({ kind: 'myWork' })).toBeUndefined();
    expect(pickedAbout({ kind: 'epic', key: 'E-1' })).toBe('E-1');
  });

  const row = { label: 'A-1', run: () => undefined };

  it('leads a new chat’s `#` with My work', () => {
    const entries = composerIssueEntries({
      label: 'Ask about',
      rows: [row],
      newChat: true,
      about: { kind: 'myWork' },
      onMyWork: () => undefined,
    });
    expect(entries.map((e) => ('label' in e ? e.label : '-'))).toEqual([
      '-',
      'My work',
      '-',
      'A-1',
    ]);
  });

  it('keeps a chat’s `#` to the issues', () => {
    const entries = composerIssueEntries({
      label: 'Mention an issue',
      rows: [row],
      newChat: false,
      about: { kind: 'myWork' },
      onMyWork: () => undefined,
    });
    expect(entries).toEqual([{ header: 'Mention an issue' }, row]);
  });
});
