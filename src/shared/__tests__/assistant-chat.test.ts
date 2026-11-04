import { describe, expect, it } from 'vitest';
import {
  CHAT_START,
  chatScopeKey,
  chatShownAt,
  chatStarted,
  chatTabs,
  chatTrail,
  newChat,
  pinChat,
  showTab,
  shownChat,
  togglePin,
  unpinTab,
} from '../assistant-chat';

const pinned = pinChat(CHAT_START, { key: 'APP-30', conversationId: 'c1' });

describe('shownChat', () => {
  it("shows the selection's newest chat", () => {
    expect(shownChat(CHAT_START, 'APP-30')).toEqual({ key: 'APP-30' });
  });

  it('is a new general chat with nothing selected', () => {
    expect(shownChat(CHAT_START, null)).toEqual({
      key: null,
      conversationId: null,
    });
  });

  it('keeps a pinned tab shown whatever is selected', () => {
    expect(shownChat(pinned, 'APP-24')).toEqual({
      key: 'APP-30',
      conversationId: 'c1',
    });
  });

  it('shows a new chat about the selection after New chat', () => {
    expect(shownChat(newChat(CHAT_START, 'APP-24'), 'APP-24')).toEqual({
      key: 'APP-24',
      conversationId: null,
    });
  });
});

describe('tabs', () => {
  it("lists the pinned tabs, then the selection's", () => {
    const tabs = chatTabs(pinned, 'APP-24');
    expect(tabs.map((t) => [t.pin.key, t.index, t.active])).toEqual([
      ['APP-30', 0, true],
      ['APP-24', null, false],
    ]);
  });

  it("drops the selection's tab while a pinned one is about it", () => {
    const following = showTab(pinned, null);
    const tabs = chatTabs(following, 'APP-30');
    expect(tabs).toHaveLength(1);
    expect(tabs[0].active).toBe(true);
  });

  it("shows the selection's tab, and a pinned one again", () => {
    const following = showTab(pinned, null);
    expect(shownChat(following, 'APP-24')).toEqual({ key: 'APP-24' });
    expect(shownChat(showTab(following, 0), 'APP-24')).toEqual({
      key: 'APP-30',
      conversationId: 'c1',
    });
  });

  it('pins the shown chat once, and unpins the active tab', () => {
    const shown = { key: 'APP-24', conversationId: 'c2' };
    const two = togglePin(showTab(pinned, null), 'APP-24', shown);
    expect(two.tabs).toEqual([pinned.tabs[0], shown]);
    expect(two.active).toBe(1);
    expect(pinChat(two, shown).tabs).toHaveLength(2);
    const back = togglePin(two, 'APP-24', shown);
    expect(back.tabs).toEqual([pinned.tabs[0]]);
    expect(back.active).toBeNull();
  });

  it('keeps the active tab when one before it unpins', () => {
    const two = pinChat(pinned, { key: 'APP-24', conversationId: 'c2' });
    const one = unpinTab(two, 0);
    expect(one.active).toBe(0);
    expect(one.tabs[0].key).toBe('APP-24');
  });
});

describe('asking', () => {
  it("never pins: the selection's tab follows on", () => {
    const state = chatStarted(
      newChat(CHAT_START, 'APP-24'),
      'APP-24',
      'APP-24',
      'c2',
    );
    expect(state.tabs).toEqual([]);
    expect(state.fresh).toBe(false);
    expect(shownChat(state, 'APP-24')).toEqual({ key: 'APP-24' });
  });

  it('shows the general chat asked in while nothing is selected', () => {
    const state = chatStarted(CHAT_START, null, null, 'g1');
    expect(shownChat(state, null)).toEqual({ key: null, conversationId: 'g1' });
  });

  it('holds what a pinned tab made', () => {
    const fresh = newChat(pinned, 'APP-24');
    expect(fresh.tabs[0]).toEqual({ key: 'APP-30', conversationId: null });
    const asked = chatStarted(fresh, 'APP-24', 'APP-30', 'c3');
    expect(asked.tabs[0]).toEqual({ key: 'APP-30', conversationId: 'c3' });
  });
});

describe('chatShownAt', () => {
  const open = { ...CHAT_START, open: true };
  const at = (over = {}) =>
    chatShownAt(open, { hidden: false, inspectorOpen: true, ...over });

  it('docks while the panel shows, else waits as the pill', () => {
    expect(at()).toBe('dock');
    expect(at({ inspectorOpen: false })).toBe('pill');
  });

  it('shows nothing closed or hidden', () => {
    expect(at({ hidden: true })).toBeNull();
    expect(
      chatShownAt(CHAT_START, { hidden: false, inspectorOpen: true }),
    ).toBeNull();
  });
});

describe('chatScopeKey', () => {
  it("names an issue's, an epic's, a project's and a rule's chat", () => {
    expect(chatScopeKey({ issueKey: 'APP-30' })).toBe('APP-30');
    expect(chatScopeKey({ scope: { kind: 'epic', key: 'APP-23' } })).toBe(
      'APP-23',
    );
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
