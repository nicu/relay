import { describe, expect, it } from 'vitest';
import {
  MockRepoQuestion,
  MockRepoQuestionCandidate,
} from '../../test/mocks/src/shared/conversations.mock';
import { answerText, pickedText } from '../conversations';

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
