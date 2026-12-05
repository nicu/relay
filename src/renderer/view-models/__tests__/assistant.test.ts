import { describe, expect, it, vi } from 'vitest';
import { MockChatSummary } from '../../../test/conversations';
import { chatPaletteSelection, historyRow } from '../assistantHistory';
import { aboutHeading, chatDateEntries, chatMenuLead } from '../assistantChat';
import {
  askLabel,
  composerAddEntries,
  composerIssueEntries,
  sendToEntries,
} from '../composer';

const NOW = Date.UTC(2026, 9, 5, 12);

describe('the chat’s Chats menu', () => {
  it('heads the About group with what the side panel shows', () => {
    const level = { key: 'A-1', kind: 'issue', label: 'A-1', current: true };
    expect(aboutHeading({ ...level, kind: 'issue' })).toBe('About A-1');
    expect(aboutHeading({ ...level, kind: 'rule', label: 'Stale PRs' })).toBe(
      'About “Stale PRs”',
    );
  });

  const row = {
    shownId: 'c2',
    now: NOW,
    markOf: () => undefined,
    onPick: vi.fn(),
  };

  it('leads with All chats and New chat, then About with its count', () => {
    const second = MockChatSummary({
      conversation: { id: 'c2', title: 'Second' },
    });
    const entries = chatMenuLead({
      ...row,
      about: {
        heading: 'About A-1',
        chats: [
          MockChatSummary({ conversation: { id: 'c1', title: '' } }),
          second,
        ],
      },
      onNew: () => undefined,
      onAll: () => undefined,
    });
    expect(entries[0]).toMatchObject({ label: 'All chats' });
    expect(entries[1]).toMatchObject({ label: 'New chat' });
    expect(entries[3]).toEqual({ header: 'About A-1 · 2' });
    expect(entries[4]).toMatchObject({
      label: 'Untitled chat',
      checked: false,
    });
    expect(entries[5]).toMatchObject({ label: 'Second', checked: true });
    (entries[5] as { run: () => void }).run();
    expect(row.onPick).toHaveBeenCalledWith(second);
  });

  it('has only New chat on the page, with nothing about the panel', () => {
    expect(chatMenuLead({ ...row, onNew: () => undefined })).toEqual([
      expect.objectContaining({ label: 'New chat' }),
    ]);
  });

  it('heads every chat by when it last moved, each led by its key', () => {
    const at = (days: number) => NOW - days * 24 * 60 * 60_000;
    const chat = (id: string, days: number, tags: string[] = []) =>
      MockChatSummary({
        conversation: { id, title: id, tags, updatedAt: at(days) },
      });
    const entries = chatDateEntries(
      [
        chat('a', 0, ['B-2']),
        chat('b', 0),
        chat('c', 1),
        chat('d', 3),
        chat('e', 20),
        chat('f', 90),
      ],
      row,
    );
    expect(
      entries.map((e) =>
        'header' in e ? `# ${e.header}` : 'label' in e ? e.label : '',
      ),
    ).toEqual([
      '# Today',
      'B-2 · a',
      'b',
      '# Yesterday',
      'c',
      '# This week',
      'd',
      '# This month',
      'e',
      '# Older',
      'f',
    ]);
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
