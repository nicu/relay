import { describe, expect, it, vi } from 'vitest';
import type { IssueDetails } from '../../../shared/data/queries';
import { BUILT_IN_RULES } from '../../../shared/rules/builtins';
import { MockChatSummary } from '../../../test/conversations';
import { MockIssue, MockIssueStatus } from '../../../test/mocks/models.mock';
import {
  aboutOfRow,
  contextRule,
  epicProgressRows,
  mentionedRows,
  newChatContextScope,
  relatedOf,
} from '../assistantContext';
import {
  chatPaletteSelection,
  historyEmpty,
  historyNodeLabel,
  historyRow,
} from '../assistantHistory';
import {
  chatHistoryEntries,
  groupHeading,
  newChatLabel,
  recentChats,
} from '../assistantChat';
import {
  askLabel,
  composerIssueEntries,
  pickedAbout,
  sendToEntries,
} from '../composer';

const NOW = Date.UTC(2026, 9, 5, 12);
const details = (issue: ReturnType<typeof MockIssue>) =>
  ({ issue }) as unknown as IssueDetails;

describe('the chat’s Chats menu', () => {
  const issue = {
    key: 'A-1',
    kind: 'issue',
    label: 'A-1',
    current: true,
  } as const;

  it('names each group and New chat for what the chat is about', () => {
    expect(groupHeading(issue)).toBe('This issue A-1');
    expect(groupHeading({ ...issue, kind: 'epic' })).toBe('This epic A-1');
    expect(
      groupHeading({
        key: 'project:A',
        kind: 'project',
        label: 'App',
        current: false,
      }),
    ).toBe('App');
    expect(newChatLabel(issue)).toBe('New chat about A-1');
    expect(newChatLabel(undefined)).toBe('New chat');
  });

  it('leads with All chats, groups the chats with their counts and checks the one shown', () => {
    const onPick = vi.fn();
    const second = MockChatSummary({
      conversation: { id: 'c2', title: 'Second' },
    });
    const entries = chatHistoryEntries({
      groups: [
        {
          heading: 'This issue A-1',
          chats: [
            MockChatSummary({ conversation: { id: 'c1', title: '' } }),
            second,
          ],
        },
        { heading: 'General', chats: [] },
      ],
      shownId: 'c2',
      now: NOW,
      markOf: () => undefined,
      onPick,
      newLabel: 'New chat about A-1',
      onNew: () => undefined,
      onAll: () => undefined,
    });
    expect(entries[0]).toMatchObject({ label: 'All chats' });
    expect(entries[2]).toEqual({ header: 'This issue A-1 · 2' });
    expect(entries[3]).toMatchObject({
      label: 'Untitled chat',
      checked: false,
    });
    expect(entries[4]).toMatchObject({ label: 'Second', checked: true });
    expect(
      entries.some((e) => 'header' in e && e.header.startsWith('General')),
    ).toBe(false);
    expect(entries.at(-1)).toMatchObject({ label: 'New chat about A-1' });
    (entries[4] as { run: () => void }).run();
    expect(onPick).toHaveBeenCalledWith(second);
  });

  it('leaves out the separator with no chats', () => {
    const entries = chatHistoryEntries({
      groups: [],
      shownId: undefined,
      now: NOW,
      markOf: () => undefined,
      onPick: () => undefined,
      newLabel: 'New chat',
      onNew: () => undefined,
      onAll: () => undefined,
    });
    expect(entries).toHaveLength(3);
  });

  it('leads a mixed group’s rows with their keys', () => {
    const entries = chatHistoryEntries({
      groups: [
        {
          heading: 'Recent',
          keyed: true,
          chats: [
            MockChatSummary({
              conversation: { issueKey: 'B-2', title: 'Why?' },
            }),
          ],
        },
      ],
      shownId: undefined,
      now: NOW,
      markOf: () => undefined,
      onPick: () => undefined,
      newLabel: 'New chat',
      onNew: () => undefined,
      onAll: () => undefined,
    });
    expect(entries[3]).toMatchObject({ label: 'B-2 · Why?' });
  });

  it('lists the newest other chats as Recent', () => {
    const chat = (id: string) => MockChatSummary({ conversation: { id } });
    const groups = [{ heading: 'This issue A-1', chats: [chat('a')] }];
    expect(
      recentChats([chat('a'), chat('b'), chat('c')], groups).map(
        (c) => c.conversation.id,
      ),
    ).toEqual(['b', 'c']);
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

  it('previews the last message as plain text, without its Markdown', () => {
    const row = historyRow(
      MockChatSummary({
        last: {
          role: 'assistant',
          text: '**Yesterday** - [NW-118](https://example.test/NW-118) got\n`a fix`',
          at: NOW,
        },
      }),
      NOW,
    );
    expect(row.actor).toBe('Assistant:');
    expect(row.detail).toBe('Yesterday - NW-118 got a fix');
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
