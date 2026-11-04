import { describe, expect, it } from 'vitest';
import type { IssueDetails } from '../data/issue-models';
import { MockChatSummary, MockMessage } from '../../test/conversations';
import { MockIssue } from '../../test/mocks/models.mock';
import {
  MockRepoQuestion,
  MockRepoQuestionCandidate,
} from '../../test/mocks/src/shared/conversations.mock';
import {
  addTags,
  answerText,
  chatSubject,
  chatTarget,
  conversationGroup,
  conversationTags,
  historyTree,
  loneTag,
  mentionedEpics,
  mentionedKeys,
  newChatScope,
  newestChatId,
  orderedChats,
  pickedText,
  scopeLabel,
  scopeTarget,
  tagsIn,
  tagsText,
  targetQuestionText,
  waitingDraft,
} from '../conversations';

const noNames = () => undefined;
const ambiguous = MockRepoQuestion({ kind: 'ambiguous', candidates: [] });
const notFound = MockRepoQuestion({ kind: 'notFound', candidates: [] });

describe('pickedText', () => {
  it('prompts with nothing picked', () => {
    expect(pickedText([])).toBe('Choose…');
  });

  it('names one, and counts the rest', () => {
    expect(pickedText(['web'])).toBe('web');
    expect(pickedText(['web', 'api', 'docs'])).toBe('web +2');
  });
});

describe('answerText', () => {
  it('prefers a linked repository’s current name, then the one when asked', () => {
    const question = MockRepoQuestion({
      candidates: [
        MockRepoQuestionCandidate({ id: 'r1', name: 'old-web' }),
        MockRepoQuestionCandidate({ id: 'r2', name: 'api' }),
      ],
    });
    const nameOf = (id: string) => (id === 'r1' ? 'web' : undefined);
    expect(
      answerText(question, { kind: 'repos', repoIds: ['r1', 'r2'] }, nameOf),
    ).toBe('Using web, api');
  });

  it('says so for a repository that’s gone', () => {
    expect(
      answerText(ambiguous, { kind: 'repos', repoIds: ['gone'] }, noNames),
    ).toBe('Using a removed repository');
  });

  it('says all repositories', () => {
    expect(answerText(ambiguous, { kind: 'all' }, noNames)).toBe(
      'Using all repositories',
    );
  });

  it('words going without code by the question', () => {
    expect(answerText(ambiguous, { kind: 'withoutCode' }, noNames)).toBe(
      'Answered without code',
    );
    expect(answerText(notFound, { kind: 'withoutCode' }, noNames)).toBe(
      'Answered from Jira only',
    );
  });

  it('words skipping by the question', () => {
    expect(answerText(ambiguous, { kind: 'skipped' }, noNames)).toBe(
      'No repository linked',
    );
    expect(answerText(notFound, { kind: 'skipped' }, noNames)).toBe(
      'Skipped: no change found',
    );
  });
});

describe('scopeLabel', () => {
  it('names a few keys, then counts them', () => {
    expect(scopeLabel({ kind: 'issues', keys: ['A-1'] })).toBe('A-1');
    expect(scopeLabel({ kind: 'issues', keys: ['A-1', 'A-2'] })).toBe(
      'A-1 and A-2',
    );
    expect(
      scopeLabel({ kind: 'issues', keys: ['A-1', 'A-2', 'A-3', 'A-4'] }),
    ).toBe('4 issues');
    expect(scopeLabel({ kind: 'issues', keys: [] })).toBe('The matched issues');
  });

  it('says This week after a list narrowed to it', () => {
    expect(scopeLabel({ kind: 'myWork', since: 'week' })).toBe(
      'My work · This week',
    );
    expect(scopeLabel({ kind: 'epic', key: 'E-1' })).toBe('Epic E-1');
  });

  it('names a sprint, JQL, a rule, or nothing', () => {
    expect(scopeLabel({ kind: 'sprint' })).toBe('Current sprint');
    expect(scopeLabel({ kind: 'sprint', name: 'PAY 12' })).toBe('PAY 12');
    expect(scopeLabel({ kind: 'jql', jql: 'a = b' })).toBe('JQL: a = b');
    expect(scopeLabel({ kind: 'rule', id: 'r' })).toBe('About a rule');
    expect(scopeLabel(undefined)).toBe('General');
  });
});

describe('waitingDraft', () => {
  const draft = (target: { kind: 'comment' } | { kind: 'description' }) =>
    ({ issueKey: 'PAY-1', target, text: 'Draft', state: 'draft' }) as const;

  it('finds the newest answer whose draft waits in the chat', () => {
    const older = MockMessage({ id: 'a', draft: draft({ kind: 'comment' }) });
    const newer = MockMessage({ id: 'b', draft: draft({ kind: 'comment' }) });
    expect(waitingDraft([older, newer])?.id).toBe('b');
  });

  it('leaves a field’s suggestion to the field', () => {
    const field = MockMessage({ draft: draft({ kind: 'description' }) });
    expect(waitingDraft([field])).toBeNull();
    expect(waitingDraft(undefined)).toBeNull();
  });
});

describe('mentionedKeys', () => {
  it('lists the newest answer’s keys first, each once', () => {
    const messages = [
      MockMessage({ text: 'PAY-1 and PAY-2' }),
      MockMessage({ role: 'user', text: 'PAY-3?' }),
      MockMessage({ text: 'PAY-2, then PAY-4' }),
      MockMessage({ text: 'PAY-5', error: 'failed' }),
    ];
    expect(mentionedKeys(messages)).toEqual(['PAY-2', 'PAY-4', 'PAY-1']);
  });
});

describe('the history', () => {
  const a = MockChatSummary({ group: 'chats', conversation: { id: 'a' } });
  const b = MockChatSummary({ group: 'scheduled', conversation: { id: 'b' } });
  const c = MockChatSummary({ group: 'chats', conversation: { id: 'c' } });

  it('groups chats in the order of each group’s newest', () => {
    const roots = historyTree([b, a, c]);
    expect(roots.map((root) => root.item)).toMatchObject([
      { group: 'scheduled', title: 'Scheduled', count: 1 },
      { group: 'chats', title: 'Chats', count: 2 },
    ]);
  });

  it('puts what a rule or a schedule started under Scheduled', () => {
    expect(conversationGroup({ origin: { kind: 'app' } })).toBe('chats');
    expect(conversationGroup({ origin: { kind: 'rule', ruleId: 'r' } })).toBe(
      'scheduled',
    );
  });

  it('orders chats by group, as the list shows them', () => {
    expect(
      orderedChats(historyTree([a, b, c])).map((s) => s.conversation.id),
    ).toEqual(['a', 'c', 'b']);
  });

  it('opens on the newest chat, or none', () => {
    expect(newestChatId([b, a])).toBe('b');
    expect(newestChatId([])).toBeNull();
  });
});

describe('newChatScope', () => {
  it('narrows My work to This week; a project is itself', () => {
    expect(newChatScope({ kind: 'myWork' }, true)).toEqual({
      kind: 'myWork',
      since: 'week',
    });
    expect(newChatScope({ kind: 'myWork' }, false)).toEqual({ kind: 'myWork' });
    expect(newChatScope({ kind: 'project', key: 'PAY' }, true)).toEqual({
      kind: 'project',
      key: 'PAY',
    });
  });
});

describe('a chat’s context', () => {
  it('opens what a chat’s scope is about, if one thing', () => {
    expect(scopeTarget({ kind: 'myWork' })).toEqual({ kind: 'myWork' });
    expect(scopeTarget({ kind: 'rule', id: 'r' })).toEqual({
      kind: 'rule',
      id: 'r',
    });
    expect(scopeTarget({ kind: 'project', key: 'PAY' })).toBeUndefined();
    expect(scopeTarget(undefined)).toBeUndefined();
  });

  it('lists the epics of what it holds, each once', () => {
    const issue = MockIssue({ epic: { key: 'E-2', summary: 'Two' } });
    const details = { issue } as unknown as IssueDetails;
    const epics = mentionedEpics(
      new Map([
        ['A-1', details],
        ['A-2', details],
      ]),
    );
    expect(epics.map((e) => e.key)).toEqual(['E-2']);
  });
});

describe('a chat’s subject', () => {
  it('makes issues and an epic its tags, anything else its scope', () => {
    expect(
      chatSubject({ kind: 'issues', keys: ['A-1', 'A-2', 'A-1'] }),
    ).toEqual({ tags: ['A-1', 'A-2'] });
    expect(chatSubject({ kind: 'epic', key: 'E-1', since: 'week' })).toEqual({
      tags: ['E-1'],
    });
    expect(chatSubject({ kind: 'project', key: 'PAY' })).toEqual({
      scope: { kind: 'project', key: 'PAY' },
      tags: [],
    });
    expect(chatSubject(undefined)).toEqual({ tags: [] });
    expect(tagsText(['A-1', 'E-1'])).toBe('#A-1 #E-1');
  });
});

describe('conversationTags', () => {
  it('lists the keys the user named, first named first, once each', () => {
    expect(
      conversationTags([
        { role: 'user', text: 'Compare #PAY-12 with PAY-14' },
        { role: 'assistant', text: 'PAY-99 is unrelated' },
        { role: 'user', text: 'and #PAY-12 again, then #OPS-3' },
      ]),
    ).toEqual(['PAY-12', 'PAY-14', 'OPS-3']);
  });
});

describe('tags', () => {
  it('reads a draft issue’s tag only with its #', () => {
    expect(tagsIn('Fill #D-3 like PAY-12, not D-4')).toEqual(['D-3', 'PAY-12']);
    expect(conversationTags([{ role: 'user', text: 'and #D-3' }])).toEqual([
      'D-3',
    ]);
  });

  it('adds what a message names after the chat’s own, once each', () => {
    expect(addTags(['A-1', 'B-2'], ['B-2', 'C-3'])).toEqual([
      'A-1',
      'B-2',
      'C-3',
    ]);
  });
});

describe('the issue a turn is for', () => {
  it('is the only tag, else the one picked while still tagged', () => {
    expect(chatTarget({ tags: ['A-1'] })).toBe('A-1');
    expect(chatTarget({ tags: ['A-1'], target: 'B-2' })).toBe('A-1');
    expect(chatTarget({ tags: ['A-1', 'B-2'] })).toBeNull();
    expect(chatTarget({ tags: ['A-1', 'B-2'], target: 'B-2' })).toBe('B-2');
    expect(chatTarget({ tags: [] })).toBeNull();
  });

  it('takes a message that is one tag alone as the answer', () => {
    expect(loneTag('#PAY-12')).toBe('PAY-12');
    expect(loneTag('  PAY-12 ')).toBe('PAY-12');
    expect(loneTag('#D-2')).toBe('D-2');
    expect(loneTag('#PAY-12 please')).toBeNull();
    expect(loneTag('#PAY-12 #PAY-14')).toBeNull();
    expect(loneTag('hello')).toBeNull();
  });

  it('says what it asks, or what became of it', () => {
    expect(targetQuestionText({ candidates: ['A-1', 'B-2'] })).toBe(
      'Which issue is this for?',
    );
    expect(targetQuestionText({ candidates: [] })).toContain('#');
    expect(targetQuestionText({ candidates: [], answer: 'A-1' })).toBe(
      'For A-1',
    );
    expect(targetQuestionText({ candidates: [], dropped: true })).toContain(
      'Not answered',
    );
  });
});
