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
  contextOfKey,
  startingContext,
  shownInChat,
  startDetail,
  startTitle,
  type ConversationPlace,
} from '../conversation-place';

const ruleScope = { kind: 'rule', id: 'r1' } as const;
const newChat: ConversationPlace = { detail: null };
const ofRule: ConversationPlace = { detail: null, scope: ruleScope };

describe('conversationTurn', () => {
  const turns = { t1: MockTurn({ issueKey: 'PAY-12', conversationId: 'c9' }) };

  it('never shows another chat’s turn in a new one', () => {
    expect(conversationTurn(turns, newChat)).toBeNull();
    expect(conversationTurn(turns, { detail: null, fresh: true })).toBeNull();
  });

  it('reads a chat’s own turn by id once it’s known', () => {
    const detail = MockDetail([], { id: 'c9' });
    expect(conversationTurn(turns, { detail })?.id).toBe('t1');
    expect(
      conversationTurn(turns, { detail: null, conversationId: 'c9' })?.id,
    ).toBe('t1');
    expect(
      conversationTurn(turns, { detail: MockDetail([], { id: 'c1' }) }),
    ).toBeNull();
  });
});

describe('what a place is', () => {
  it('tells a new chat from a rule’s', () => {
    expect(isNewChat(newChat)).toBe(true);
    expect(isNewChat(ofRule)).toBe(false);
    expect(pendingScope(ofRule)).toEqual(ruleScope);
    expect(isNewChat({ detail: MockDetail() })).toBe(false);
  });

  it('keeps the box with its chat, or the scope it will have', () => {
    expect(composerOwner(ofRule)).toContain('rule');
    expect(composerOwner({ detail: MockDetail() })).toBe('c1');
    expect(composerOwner(newChat)).toBe('');
  });

  it('tells an outside app what the chat is about: its tags and scope', () => {
    const detail = MockDetail([], {
      tags: ['PAY-12', 'PAY-14'],
      scope: { kind: 'myWork' },
    });
    expect(placeSubject({ detail })).toEqual({
      tags: ['PAY-12', 'PAY-14'],
      scope: { kind: 'myWork' },
    });
    expect(placeSubject(ofRule)).toEqual({ scope: ruleScope });
    expect(placeSubject(newChat)).toEqual({});
  });
});

describe('what the start state and box say', () => {
  it('names the subject, or the user’s work', () => {
    expect(startTitle({ ...ofRule, subject: '“Stale”' })).toBe(
      'Ask about “Stale”',
    );
    expect(startTitle(newChat)).toBe('Ask about your Jira work');
  });

  it('says a rule’s chat changes nothing until accepted', () => {
    expect(startDetail(ofRule)).toMatch(/nothing is saved/);
    const started = { detail: MockDetail([], { scope: ruleScope }) };
    expect(startDetail(started)).toMatch(/nothing is saved/);
  });

  it('says a project’s, and that a chat reads what it tags', () => {
    expect(
      startDetail({ detail: null, scope: { kind: 'project', key: 'A' } }),
    ).toContain('this project');
    expect(startDetail(newChat)).toContain('tag with #');
  });

  it('asks a follow-up once a chat runs', () => {
    expect(askPlaceholder({ detail: MockDetail() })).toBe('Ask a follow-up…');
    expect(askPlaceholder(newChat)).toContain('# to tag an issue');
    expect(askPlaceholder({ ...ofRule, subject: 'Stale' })).toBe(
      'Ask about Stale…',
    );
  });
});

describe('questions and answers', () => {
  const asked = MockMessage({ id: 'q1', role: 'user', text: 'Why?' });
  const ran = MockMessage({ id: 'q2', role: 'user', skillId: 'r' });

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
      draft: {
        issueKey: 'PAY-12',
        target: { kind: 'comment' },
        text: 'x',
        state: 'draft',
      },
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

  it('draws a question about which issue as a row', () => {
    expect(
      shownInChat(
        MockMessage({
          role: 'system',
          targetQuestion: { candidates: ['A-1', 'B-2'] },
        }),
      ),
    ).toBe(true);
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

  it('places a loaded chat as it is, whatever the selection', () => {
    const detail = MockDetail([], { tags: ['B-2'] });
    expect(place({ detail })).toEqual({ detail, subject: undefined });
  });

  it('places a rule’s or a project’s first chat on its scope', () => {
    expect(place({ key: 'rule:r' })).toMatchObject({
      scope: { kind: 'rule', id: 'r' },
    });
    expect(place({ key: 'project:A' })).toMatchObject({
      scope: { kind: 'project', key: 'A' },
    });
  });

  it('places a chat not loaded yet by its id', () => {
    expect(place({ conversationId: 'c9' })).toMatchObject({
      detail: null,
      conversationId: 'c9',
      fresh: false,
    });
  });

  it('is a new chat for an issue’s key, or none: the key is a tag', () => {
    expect(place()).toMatchObject({ detail: null, fresh: true });
    expect(place({ key: null })).toMatchObject({ detail: null, fresh: true });
  });
});

describe('a new chat’s context', () => {
  it('is an issue’s tag, or a project’s or a rule’s scope', () => {
    expect(contextOfKey('PAY-12')).toEqual({ tags: ['PAY-12'] });
    expect(contextOfKey('project:PAY')).toEqual({
      scope: { kind: 'project', key: 'PAY' },
    });
    expect(contextOfKey(null)).toBeUndefined();
  });

  it('tags every row of several, and scopes a release', () => {
    expect(contextOfKey('issues:PAY-1 PAY-4')).toEqual({
      tags: ['PAY-1', 'PAY-4'],
    });
    expect(contextOfKey('release:#4.2')).toEqual({
      scope: { kind: 'release', name: '4.2' },
    });
  });

  it('is what the chat starts with, until it exists', () => {
    const place: ConversationPlace = {
      detail: null,
      context: { tags: ['PAY-12'] },
    };
    expect(startingContext(place)).toEqual({ tags: ['PAY-12'] });
    // Its box is still the new chat's.
    expect(composerOwner(place)).toBe('');
    expect(startingContext({ ...place, detail: MockDetail([]) })).toEqual({});
    expect(
      startDetail({ detail: null, context: { scope: ruleScope } }),
    ).toContain('nothing is saved');
  });
});
