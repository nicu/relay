import { describe, expect, it } from 'vitest';
import {
  CHAT_START,
  chatAbout,
  chatScopeKey,
  chatShownAt,
  chatStarted,
  chatTrail,
  newChat,
  showConversation,
} from '../assistant-chat';

const shown = showConversation(CHAT_START, 'c1');

describe('the chat shown', () => {
  it('starts as a new chat about nothing', () => {
    expect(CHAT_START.conversationId).toBeNull();
    expect(CHAT_START.newScope).toBeNull();
  });

  it('shows a picked chat until another is picked or started', () => {
    expect(shown.conversationId).toBe('c1');
    const fresh = newChat(shown);
    expect(fresh.conversationId).toBeNull();
    expect(chatStarted(fresh, 'c2').conversationId).toBe('c2');
  });
});

describe('chatAbout', () => {
  it("prefills an issue's tag in a new chat, replacing ✦'s last one", () => {
    const first = chatAbout(CHAT_START, 'APP-30');
    expect(first.prefill).toEqual({ key: 'APP-30', replace: null });
    expect(first.state.conversationId).toBeNull();
    const second = chatAbout(first.state, 'APP-23');
    expect(second.prefill).toEqual({ key: 'APP-23', replace: 'APP-30' });
    expect(second.state.prefilled).toBe('APP-23');
  });

  it('starts a new chat for it once something was asked', () => {
    const { state, prefill } = chatAbout(shown, 'APP-30');
    expect(state.conversationId).toBeNull();
    expect(prefill).toEqual({ key: 'APP-30', replace: null });
  });

  it('replaces the tag left in a new chat’s box after another chat showed', () => {
    const tagged = chatAbout(CHAT_START, 'APP-30').state;
    const back = chatAbout(showConversation(tagged, 'c1'), 'APP-23');
    expect(back.prefill).toEqual({ key: 'APP-23', replace: 'APP-30' });
  });

  it("starts a project's or a rule's new chat with its scope, once", () => {
    const { state, prefill } = chatAbout(shown, 'project:APP');
    expect(prefill).toBeNull();
    expect(state).toMatchObject({
      conversationId: null,
      newScope: 'project:APP',
    });
    expect(chatAbout(state, 'project:APP').state).toBe(state);
    expect(chatAbout(state, 'rule:r1').state.newScope).toBe('rule:r1');
  });

  it('keeps a new chat about nothing for none', () => {
    const tagged = chatAbout(CHAT_START, 'APP-30').state;
    expect(chatAbout(tagged, null).state).toBe(tagged);
    expect(chatAbout(shown, null).state.conversationId).toBeNull();
  });

  it('forgets the tag once asked, its box emptied', () => {
    const tagged = chatAbout(CHAT_START, 'APP-30').state;
    expect(chatStarted(tagged, 'c2').prefilled).toBeNull();
    expect(newChat(tagged).prefilled).toBe('APP-30');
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

  it('is the side panel’s tab as a tab, else waits as the pill', () => {
    const tab = { ...open, place: 'tab' as const };
    const where = (inspectorOpen: boolean) =>
      chatShownAt(tab, { hidden: false, inspectorOpen });
    expect(where(true)).toBe('tab');
    expect(where(false)).toBe('pill');
  });

  it('shows nothing closed or hidden', () => {
    expect(at({ hidden: true })).toBeNull();
    expect(
      chatShownAt(CHAT_START, { hidden: false, inspectorOpen: true }),
    ).toBeNull();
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
