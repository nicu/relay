import { describe, expect, it } from 'vitest';
import type { IssueDetails } from '../data/issue-models';
import { MockChatSummary, MockMessage } from '../../test/conversations';
import { MockIssue } from '../../test/mocks/models.mock';
import {
  MockRepoQuestion,
  MockRepoQuestionCandidate,
} from '../../test/mocks/src/shared/conversations.mock';
import {
  answerText,
  conversationTags,
  historyTree,
  mentionedEpics,
  mentionedKeys,
  newChatScope,
  newestChatId,
  orderedChats,
  pickedText,
  scopeLabel,
  scopeTarget,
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
    ({ target, text: 'Draft', state: 'draft' }) as const;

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
  const a = MockChatSummary({ group: 'issues', conversation: { id: 'a' } });
  const b = MockChatSummary({ group: 'general', conversation: { id: 'b' } });
  const c = MockChatSummary({ group: 'issues', conversation: { id: 'c' } });

  it('groups chats in the order of each group’s newest', () => {
    const roots = historyTree([b, a, c]);
    expect(roots.map((root) => root.item)).toMatchObject([
      { group: 'general', count: 1 },
      { group: 'issues', count: 2 },
    ]);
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
  it('narrows a list to This week, never one issue', () => {
    expect(newChatScope({ kind: 'myWork' }, true)).toEqual({
      kind: 'myWork',
      since: 'week',
    });
    expect(newChatScope({ kind: 'epic', key: 'E-1' }, false)).toEqual({
      kind: 'epic',
      key: 'E-1',
    });
    expect(newChatScope({ kind: 'issue', key: 'A-1' }, true)).toEqual({
      kind: 'issues',
      keys: ['A-1'],
    });
  });
});

describe('a general chat’s context', () => {
  it('opens what a general chat is about, if one thing', () => {
    expect(scopeTarget({ kind: 'epic', key: 'E-1' })).toEqual({
      kind: 'issue',
      key: 'E-1',
    });
    expect(scopeTarget({ kind: 'issues', keys: ['A-1'] })).toEqual({
      kind: 'issue',
      key: 'A-1',
    });
    expect(scopeTarget({ kind: 'issues', keys: ['A', 'B'] })).toBeUndefined();
    expect(scopeTarget({ kind: 'myWork' })).toEqual({ kind: 'myWork' });
    expect(scopeTarget({ kind: 'rule', id: 'r' })).toEqual({
      kind: 'rule',
      id: 'r',
    });
    expect(scopeTarget(undefined)).toBeUndefined();
  });

  it('lists the scope’s own epic first, each once', () => {
    const issue = MockIssue({ epic: { key: 'E-2', summary: 'Two' } });
    const details = { issue } as unknown as IssueDetails;
    const epics = mentionedEpics(
      { kind: 'epic', key: 'E-1' },
      new Map([
        ['A-1', details],
        ['A-2', details],
      ]),
    );
    expect(epics.map((e) => e.key)).toEqual(['E-1', 'E-2']);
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
