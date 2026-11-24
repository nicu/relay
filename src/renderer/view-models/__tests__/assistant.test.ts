import { describe, expect, it, vi } from 'vitest';
import type { IssueDetails } from '../../../shared/data/queries';
import { BUILT_IN_RULES } from '../../../shared/rules/builtins';
import { MockChatSummary } from '../../../test/conversations';
import { MockIssue } from '../../../test/mocks/models.mock';
import {
  contextRule,
  epicProgressRows,
  mentionedRows,
  newChatContextScope,
} from '../assistantContext';
import {
  chatPaletteSelection,
  historyEmpty,
  historyNodeLabel,
  historyRow,
} from '../assistantHistory';
import {
  aboutHeading,
  chatHistoryEntries,
  recentChats,
} from '../assistantChat';
import {
  askLabel,
  composerAddEntries,
  composerIssueEntries,
  sendToEntries,
} from '../composer';

const NOW = Date.UTC(2026, 9, 5, 12);
const details = (issue: ReturnType<typeof MockIssue>) =>
  ({ issue }) as unknown as IssueDetails;

describe('the chat’s Chats menu', () => {
  it('heads the About group with what the side panel shows', () => {
    const level = { key: 'A-1', kind: 'issue', label: 'A-1', current: true };
    expect(aboutHeading({ ...level, kind: 'issue' })).toBe('About A-1');
    expect(aboutHeading({ ...level, kind: 'rule', label: 'Stale PRs' })).toBe(
      'About “Stale PRs”',
    );
  });

  it('leads with All chats, groups the chats with their counts and checks the one shown', () => {
    const onPick = vi.fn();
    const second = MockChatSummary({
      conversation: { id: 'c2', title: 'Second' },
    });
    const entries = chatHistoryEntries({
      groups: [
        {
          heading: 'About A-1',
          chats: [
            MockChatSummary({ conversation: { id: 'c1', title: '' } }),
            second,
          ],
        },
        { heading: 'Recent', chats: [] },
      ],
      shownId: 'c2',
      now: NOW,
      markOf: () => undefined,
      onPick,
      onNew: () => undefined,
      onAll: () => undefined,
    });
    expect(entries[0]).toMatchObject({ label: 'All chats' });
    expect(entries[2]).toEqual({ header: 'About A-1 · 2' });
    expect(entries[3]).toMatchObject({
      label: 'Untitled chat',
      checked: false,
    });
    expect(entries[4]).toMatchObject({ label: 'Second', checked: true });
    expect(
      entries.some((e) => 'header' in e && e.header.startsWith('Recent')),
    ).toBe(false);
    expect(entries.at(-1)).toMatchObject({ label: 'New chat' });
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
              conversation: { tags: ['B-2', 'C-3'], title: 'Why?' },
            }),
          ],
        },
      ],
      shownId: undefined,
      now: NOW,
      markOf: () => undefined,
      onPick: () => undefined,
      onNew: () => undefined,
      onAll: () => undefined,
    });
    expect(entries[3]).toMatchObject({ label: 'B-2 · Why?' });
  });

  it('lists the newest other chats as Recent', () => {
    const chat = (id: string) => MockChatSummary({ conversation: { id } });
    const groups = [{ heading: 'About A-1', chats: [chat('a')] }];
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
    expect(
      lead({ conversation: { scope: { kind: 'rule', id: 'r' } } }),
    ).toEqual({ icon: 'rule' });
    expect(lead({ group: 'chats' })).toEqual({ icon: 'sparkle' });
  });

  it('names its tags, the first two, then how many more', () => {
    const row = historyRow(
      MockChatSummary({
        conversation: { tags: ['A-1', 'B-2', 'C-3', 'D-4'], title: 'Why?' },
      }),
      NOW,
    );
    expect(row).toMatchObject({
      tags: ['A-1', 'B-2'],
      moreTags: 2,
      title: 'Why?',
    });
  });

  it('titles a rule’s chat with the rule', () => {
    const row = historyRow(
      MockChatSummary({
        conversation: { scope: { kind: 'rule', id: 'r' }, title: 'Chat' },
        ruleName: 'Stale',
      }),
      NOW,
    );
    expect(row.title).toBe('Stale');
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

  it('finds a row by its title', () => {
    expect(
      historyNodeLabel({
        kind: 'group',
        group: 'chats',
        title: 'Chats',
        count: 1,
      }),
    ).toBe('Chats');
    expect(
      historyNodeLabel({
        kind: 'chat',
        summary: MockChatSummary({ conversation: { title: 'Fix it' } }),
      }),
    ).toBe('Fix it');
  });

  it('tells no chats from no matches', () => {
    expect(historyEmpty(false).title).toBe('No chats yet');
    expect(historyEmpty(true).title).toBe('No chats here');
    expect(historyEmpty(true, 'refund').title).toBe('No chats match “refund”');
  });

  it('offers ⌘K the one issue a chat is for', () => {
    const chat = MockChatSummary({
      conversation: { tags: ['A-1'], title: 'T' },
    });
    expect(chatPaletteSelection(chat)).toMatchObject({
      key: 'A-1',
      issueKeys: ['A-1'],
      title: 'T',
    });
    expect(
      chatPaletteSelection(
        MockChatSummary({ conversation: { tags: ['A-1', 'B-2'] } }),
      ),
    ).toBeNull();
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

  it('names a new chat’s scope', () => {
    expect(newChatContextScope({ kind: 'myWork' }, true)).toEqual({
      label: 'My work · This week',
    });
    expect(newChatContextScope({ kind: 'project', key: 'PAY' }, true)).toEqual({
      label: 'Project PAY',
    });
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

  const row = { label: 'A-1', run: () => undefined };

  it('lists the issues to tag on `#`', () => {
    const entries = composerIssueEntries({
      label: 'Tag an issue',
      rows: [row],
    });
    expect(entries).toEqual([{ header: 'Tag an issue' }, row]);
  });

  it('leads `#` with what the page shows, once', () => {
    const shown = { label: 'Shown', issueKey: 'A-1', run: () => undefined };
    const other = { label: 'Other', issueKey: 'A-2', run: () => undefined };
    const entries = composerIssueEntries({
      label: 'Tag an issue',
      page: [shown],
      rows: [{ ...shown }, other],
    });
    expect(
      entries.map((e) => ('header' in e ? e.header : 'label' in e && e.label)),
    ).toEqual(['This page', 'Shown', 'Tag an issue', 'Other']);
  });

  it('lists what `/` adds, Skills only when the chat has some', () => {
    const add = (skills: (typeof row)[]) =>
      composerAddEntries({
        skills,
        people: async () => [],
        findPeople: async () => [],
        issues: () => [row],
        findIssues: async () => [],
      }).map((entry) => 'label' in entry && entry.label);
    expect(add([row])).toEqual(['Skills', 'People', 'Issues']);
    expect(add([])).toEqual(['People', 'Issues']);
  });
});
