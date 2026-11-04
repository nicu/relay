import { describe, expect, it } from 'vitest';
import { MockDetail, MockMessage, MockTurn } from '../../test/conversations';
import {
  answerComment,
  askPlaceholder,
  composerOwner,
  conversationStarted,
  conversationTurn,
  isNewChat,
  neighbourOf,
  newestPlainAnswer,
  pendingScope,
  placeSubject,
  questionToEdit,
  chatPlace,
  startDetail,
  startTitle,
  type ConversationPlace,
} from '../conversation-place';

const ruleScope = { kind: 'rule', id: 'r1' } as const;
const newChat: ConversationPlace = { detail: null };
const ofRule: ConversationPlace = { detail: null, scope: ruleScope };
const ofIssue: ConversationPlace = { issueKey: 'PAY-12', detail: null };

describe('conversationTurn', () => {
  const turns = { t1: MockTurn({ issueKey: 'PAY-12', conversationId: 'c9' }) };

  it('finds any turn on an issue before its chat has loaded', () => {
    expect(conversationTurn(turns, ofIssue)?.id).toBe('t1');
  });

  it('never shows another chat’s turn in a new one', () => {
    expect(conversationTurn(turns, newChat)).toBeNull();
    expect(conversationTurn(turns, { ...ofIssue, fresh: true })).toBeNull();
  });

  it('reads a chat’s own turn by id once it’s known', () => {
    const detail = MockDetail([], { id: 'c9' });
    expect(conversationTurn(turns, { detail })?.id).toBe('t1');
    expect(
      conversationTurn(turns, { detail: MockDetail([], { id: 'c1' }) }),
    ).toBeNull();
  });
});

describe('what a place is', () => {
  it('tells a new chat from a rule’s and an issue’s', () => {
    expect(isNewChat(newChat)).toBe(true);
    expect(isNewChat(ofRule)).toBe(false);
    expect(pendingScope(ofRule)).toEqual(ruleScope);
    expect(isNewChat(ofIssue)).toBe(false);
  });

  it('keeps an issue’s box as its chat starts', () => {
    const started = { issueKey: 'PAY-12', detail: MockDetail() };
    expect(composerOwner(ofIssue)).toBe(composerOwner(started));
    expect(composerOwner(ofRule)).toContain('rule');
    expect(composerOwner({ detail: MockDetail() })).toBe('c1');
  });

  it('tells an outside app what the chat is about', () => {
    expect(placeSubject(ofIssue)).toEqual({ issueKey: 'PAY-12' });
    expect(placeSubject(ofRule)).toEqual({ scope: ruleScope });
    expect(placeSubject(newChat)).toEqual({});
  });
});

describe('what the start state and box say', () => {
  it('names the subject, the issue, or the user’s work', () => {
    expect(startTitle({ ...ofRule, subject: '“Stale”' })).toBe(
      'Ask about “Stale”',
    );
    expect(startTitle(ofIssue)).toContain('PAY-12');
    expect(startTitle(newChat)).toBe('Ask about your Jira work');
  });

  it('mentions code only with a repository linked', () => {
    expect(startDetail(ofIssue, true)).toContain('and its code');
    expect(startDetail(ofIssue, false)).not.toContain('code');
  });

  it('says a rule’s chat changes nothing until accepted', () => {
    expect(startDetail(ofRule, false)).toMatch(/nothing is saved/);
    const started = { detail: MockDetail([], { scope: ruleScope }) };
    expect(startDetail(started, false)).toMatch(/nothing is saved/);
    expect(startDetail(newChat, false)).toBeUndefined();
  });

  it('asks a follow-up once a chat runs', () => {
    expect(askPlaceholder({ detail: MockDetail() })).toBe('Ask a follow-up…');
    expect(askPlaceholder(newChat)).toBe('Ask about your Jira work…');
    expect(askPlaceholder(newChat, 'PAY-7')).toContain('PAY-7');
    expect(askPlaceholder(ofIssue)).toContain('PAY-12');
  });
});

describe('questions and answers', () => {
  const asked = MockMessage({ id: 'q1', role: 'user', text: 'Why?' });
  const ran = MockMessage({ id: 'q2', role: 'user', recipeId: 'r' });

  it('edits the newest question in words, or the one named', () => {
    expect(questionToEdit([asked, ran])?.id).toBe('q1');
    expect(questionToEdit([asked, ran], 'q2')?.id).toBe('q2');
    expect(questionToEdit([ran])).toBeUndefined();
  });

  it('passes over drafts and failures for the newest plain answer', () => {
    const plain = MockMessage({ id: 'a1' });
    const failed = MockMessage({ id: 'a2', error: 'No model' });
    const draft = MockMessage({
      id: 'a3',
      draft: { target: { kind: 'comment' }, text: 'x', state: 'draft' },
    });
    expect(newestPlainAnswer([plain, failed, draft])?.id).toBe('a1');
  });

  it('posts a plain answer as it stands, on its issue only', () => {
    const plain = MockMessage({ text: 'Done' });
    expect(answerComment(plain, 'PAY-12')).toEqual({
      key: 'PAY-12',
      body: 'Done',
    });
    expect(answerComment(plain, undefined)).toBeNull();
    expect(answerComment(null, 'PAY-12')).toBeNull();
    expect(answerComment(MockMessage({ role: 'user' }), 'PAY-12')).toBeNull();
  });
});

describe('neighbourOf', () => {
  it('moves on to the next, else the one before, else none', () => {
    expect(neighbourOf(['a', 'b', 'c'], 1)).toBe('c');
    expect(neighbourOf(['a', 'b', 'c'], 2)).toBe('b');
    expect(neighbourOf(['a'], 0)).toBeUndefined();
  });
});

describe('conversationStarted', () => {
  it('is false until something is asked or on its way', () => {
    expect(conversationStarted({}, { detail: MockDetail() })).toBe(false);
  });

  it('is true with a message, or a turn with none yet', () => {
    const detail = MockDetail([MockMessage()]);
    expect(conversationStarted({}, { detail })).toBe(true);
    expect(
      conversationStarted(
        { t1: MockTurn() },
        { detail: MockDetail([], { id: 'c1' }) },
      ),
    ).toBe(true);
  });

  it('counts no tool output or bare system note as asked', () => {
    const detail = MockDetail([
      MockMessage({ role: 'tool' }),
      MockMessage({ role: 'system' }),
    ]);
    expect(conversationStarted({}, { detail })).toBe(false);
  });
});

describe('what a chat reads', () => {
  it('says an epic’s and a project’s, not an issue’s', () => {
    expect(startDetail({ ...ofIssue, epic: true }, true)).toContain(
      'this epic and its issues',
    );
    expect(
      startDetail(
        { detail: null, scope: { kind: 'project', key: 'A' } },
        false,
      ),
    ).toContain('this project');
  });
});

describe('the window’s chat', () => {
  const place = (over = {}) =>
    chatPlace({
      detail: null,
      key: 'A-1',
      conversationId: undefined,
      fresh: false,
      subject: undefined,
      ...over,
    });

  it('places a chat on its own issue, whatever the selection', () => {
    const detail = MockDetail([], { issueKey: 'B-2' });
    expect(place({ detail })).toEqual({ issueKey: 'B-2', detail });
  });

  it('places a rule’s or a project’s first chat on its scope', () => {
    expect(place({ key: 'rule:r' })).toMatchObject({
      issueKey: undefined,
      scope: { kind: 'rule', id: 'r' },
    });
    expect(place({ key: 'project:A' })).toMatchObject({
      scope: { kind: 'project', key: 'A' },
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

  it('is a new general chat with no scope', () => {
    expect(place({ key: null })).toEqual({
      issueKey: undefined,
      detail: null,
      fresh: true,
    });
  });
});
