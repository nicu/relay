import { describe, expect, it } from 'vitest';
import {
  CHAT_START,
  MAX_CHAT_TABS,
  chatAbout,
  chatContext,
  chatScopeKey,
  chatStarted,
  chatTrail,
  closeTab,
  dropContext,
  newChat,
  pressNew,
  pressTab,
  showConversation,
} from '../assistant-chat';

const shown = showConversation(CHAT_START, 'c1');

describe('the chat shown', () => {
  it('starts as a new chat about nothing, no tabs', () => {
    expect(CHAT_START).toMatchObject({
      open: false,
      conversationId: null,
      newScope: null,
      tabs: [],
    });
  });

  it('shows a picked chat as a tab until another is picked or started', () => {
    expect(shown).toMatchObject({ conversationId: 'c1', tabs: ['c1'] });
    const fresh = newChat(shown);
    expect(fresh.conversationId).toBeNull();
    // The chat shown before keeps its tab.
    expect(fresh.tabs).toEqual(['c1']);
    expect(chatStarted(fresh, 'c2').tabs).toEqual(['c1', 'c2']);
  });

  it('keeps each chat once, the oldest dropped past the most', () => {
    expect(showConversation(shown, 'c1').tabs).toEqual(['c1']);
    let many = CHAT_START;
    for (let i = 0; i <= MAX_CHAT_TABS; i++) {
      many = showConversation(many, `c${i}`);
    }
    expect(many.tabs).toHaveLength(MAX_CHAT_TABS);
    expect(many.tabs[0]).toBe('c1');
  });
});

describe('the status bar', () => {
  it('a tab shows its chat, and folds it pressed again', () => {
    const open = pressTab(shown, 'c2');
    expect(open).toMatchObject({ open: true, conversationId: 'c2' });
    expect(open.tabs).toEqual(['c1', 'c2']);
    const folded = pressTab(open, 'c2');
    expect(folded).toMatchObject({ open: false, conversationId: 'c2' });
    expect(folded.tabs).toEqual(['c1', 'c2']);
  });

  it('✦ shows the new chat, and folds it pressed again', () => {
    const fresh = pressNew({ ...shown, open: true });
    expect(fresh).toMatchObject({ open: true, conversationId: null });
    expect(pressNew(fresh).open).toBe(false);
  });

  it('closing the tab shown closes the panel; another just goes', () => {
    const two = { ...showConversation(shown, 'c2'), open: true };
    expect(closeTab(two, 'c1')).toMatchObject({
      open: true,
      conversationId: 'c2',
      tabs: ['c2'],
    });
    expect(closeTab(two, 'c2')).toMatchObject({
      open: false,
      conversationId: null,
      tabs: ['c1'],
    });
  });
});

describe('chatAbout', () => {
  it('opens a new chat about the key, the chat shown keeping its tab', () => {
    const about = chatAbout(shown, 'APP-30');
    expect(about).toMatchObject({
      open: true,
      conversationId: null,
      newScope: 'APP-30',
      tabs: ['c1'],
    });
  });
});

describe('chatContext', () => {
  it('is what ✦ pinned, else what the page shows', () => {
    expect(chatContext(CHAT_START, 'APP-12')).toBe('APP-12');
    expect(chatContext(chatAbout(CHAT_START, 'project:APP'), 'APP-12')).toBe(
      'project:APP',
    );
    expect(chatContext(CHAT_START, null)).toBeNull();
  });

  it('is none once × took it off, until the page shows another', () => {
    const dropped = dropContext(CHAT_START, 'APP-12');
    expect(chatContext(dropped, 'APP-12')).toBeNull();
    expect(chatContext(dropped, 'APP-13')).toBe('APP-13');
    // ✦ pins one again; × on a pinned one shows none, not the page's.
    const pinned = chatAbout(dropped, 'APP-30');
    expect(chatContext(pinned, 'APP-12')).toBe('APP-30');
    expect(chatContext(dropContext(pinned, 'APP-12'), 'APP-12')).toBeNull();
  });

  it('is none once the chat is asked in', () => {
    expect(chatContext(shown, 'APP-12')).toBeNull();
  });
});

describe('chatScopeKey', () => {
  it("names a project's and a rule's chat", () => {
    expect(chatScopeKey({ scope: { kind: 'project', key: 'APP' } })).toBe(
      'project:APP',
    );
    expect(chatScopeKey({ scope: { kind: 'rule', id: 'r1' } })).toBe('rule:r1');
    expect(chatScopeKey({ scope: { kind: 'myWork' } })).toBeNull();
  });
});

describe('chatTrail', () => {
  const projectName = (key: string) =>
    key === 'APP' ? 'Relay app' : undefined;

  it("lists an issue's project and epic above it", () => {
    const trail = chatTrail({
      key: 'APP-30',
      epic: { key: 'APP-23', summary: 'Relay Epic' },
      projectName,
    });
    expect(trail.map((l) => [l.kind, l.label, l.current])).toEqual([
      ['project', 'Relay app', false],
      ['epic', 'Relay Epic', false],
      ['issue', 'APP-30', true],
    ]);
    expect(trail[0].key).toBe('project:APP');
  });

  it('names an epic by its name, its key as the hint', () => {
    const [, epic] = chatTrail({
      key: 'APP-23',
      isEpic: true,
      summary: 'Relay Epic',
    });
    expect(epic).toMatchObject({ label: 'Relay Epic', hint: 'APP-23' });
  });

  it("lists an epic's project, and a project alone", () => {
    expect(
      chatTrail({ key: 'APP-23', isEpic: true }).map((l) => l.kind),
    ).toEqual(['project', 'epic']);
    expect(chatTrail({ key: 'project:APP', projectName })).toEqual([
      {
        key: 'project:APP',
        kind: 'project',
        label: 'Relay app',
        short: 'APP',
        current: true,
      },
    ]);
  });

  it('has one level for a rule or a general chat', () => {
    expect(chatTrail({ key: 'rule:r1', ruleName: 'Stale PRs' })).toHaveLength(
      1,
    );
    expect(chatTrail({ key: null })[0].label).toBe('Your Jira work');
  });
});
