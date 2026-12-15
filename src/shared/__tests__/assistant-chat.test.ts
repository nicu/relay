import { describe, expect, it } from 'vitest';
import {
  CHAT_START,
  chatAbout,
  chatContext,
  chatScopeKey,
  chatStarted,
  chatTrail,
  closeChatShown,
  closeShown,
  dropContext,
  issuesKey,
  keyIssue,
  keyIssues,
  keyScope,
  newChat,
  CLOSED_RUNS_KEPT,
  closeRun,
  openRuns,
  showConversation,
} from '../assistant-chat';

const shown = showConversation(CHAT_START, 'c1');

describe('the chat shown', () => {
  it('starts as a new chat about nothing, folded', () => {
    expect(CHAT_START).toMatchObject({
      open: false,
      conversationId: null,
      newScope: null,
    });
  });

  it('shows a picked chat until another is picked or started', () => {
    expect(shown).toMatchObject({ conversationId: 'c1' });
    const fresh = newChat(shown);
    expect(fresh.conversationId).toBeNull();
    expect(chatStarted(fresh, 'c2').conversationId).toBe('c2');
  });

  it('closing the chat shown folds the panel to a new chat; another changes nothing', () => {
    const two = { ...showConversation(shown, 'c2'), open: true };
    expect(closeShown(two, 'c1')).toBe(two);
    expect(closeShown(two, 'c2')).toMatchObject({
      open: false,
      conversationId: null,
    });
  });
});

describe('closing with ×', () => {
  it('folds the panel to a new chat', () => {
    expect(closeChatShown({ ...shown, open: true })).toMatchObject({
      open: false,
      conversationId: null,
    });
  });

  it('a new chat just folds', () => {
    const fresh = { ...CHAT_START, open: true };
    expect(closeChatShown(fresh)).toMatchObject({ open: false });
  });

  it('closes its run until it shows again or answers again', () => {
    const closed = closeRun(['c2'], 'c1');
    expect(closed).toEqual(['c2', 'c1']);
    expect(closeRun(closed, 'c2')).toEqual(['c1', 'c2']);
    expect(openRuns(closed, new Set(['c3']))).toBe(closed);
    expect(openRuns(closed, new Set(['c1']))).toEqual(['c2']);
  });

  it('keeps only the newest closed runs', () => {
    let closed: readonly string[] = [];
    for (let n = 0; n <= CLOSED_RUNS_KEPT; n++)
      closed = closeRun(closed, `c${n}`);
    expect(closed).toHaveLength(CLOSED_RUNS_KEPT);
    expect(closed[0]).toBe('c1');
  });
});

describe('chatAbout', () => {
  it('opens a new chat about the key', () => {
    expect(chatAbout(shown, 'APP-30')).toMatchObject({
      open: true,
      conversationId: null,
      newScope: 'APP-30',
    });
  });
});

describe('a context key', () => {
  it('names several rows as one, one row as its own key', () => {
    expect(issuesKey(['A-1', 'A-2'])).toBe('issues:A-1 A-2');
    expect(issuesKey(['A-1'])).toBe('A-1');
    expect(issuesKey([])).toBeNull();
    expect(keyIssues('issues:A-1 A-2')).toEqual(['A-1', 'A-2']);
    expect(keyIssue('issues:A-1 A-2')).toBeUndefined();
    expect(keyIssue('A-1')).toBe('A-1');
    expect(keyIssues('project:A')).toEqual([]);
  });

  it('reads a release page as a release, by name', () => {
    expect(keyScope('release:#4.2')).toEqual({ kind: 'release', name: '4.2' });
    expect(chatScopeKey({ scope: { kind: 'release', name: '4.2' } })).toBe(
      'release:#4.2',
    );
    expect(chatTrail({ key: 'release:#4.2' })).toMatchObject([
      { kind: 'release', label: 'Release 4.2', current: true },
    ]);
    expect(chatTrail({ key: 'issues:A-1 A-2' })).toMatchObject([
      { kind: 'issues', label: 'A-1 and A-2' },
    ]);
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
