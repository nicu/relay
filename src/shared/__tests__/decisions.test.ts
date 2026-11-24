import { describe, expect, it } from 'vitest';
import {
  MockIssue,
  MockIssueComment,
  MockPerson,
} from '../../test/mocks/models.mock';
import {
  decidedOn,
  decisionDay,
  decisionDraft,
  decisionEpicOf,
  decisionMeta,
  decisionSourceProblem,
} from '../decisions';

const NOW = new Date(2026, 10, 12, 15, 0).getTime();
const ana = MockPerson({ id: 'ana', name: 'Ana Pop' });

describe('the epic a decision is kept on', () => {
  it('is the issue’s epic, or the issue when it is one', () => {
    const story = MockIssue({
      key: 'NW-12',
      type: 'Story',
      epic: { key: 'NW-100', summary: 'Supplier portal' },
    });
    expect(decisionEpicOf(story)).toBe('NW-100');
    expect(decisionEpicOf(MockIssue({ key: 'NW-100', type: 'Epic' }))).toBe(
      'NW-100',
    );
    expect(
      decisionEpicOf(MockIssue({ type: 'Task', epic: undefined })),
    ).toBeNull();
  });
});

describe('a decision prefilled', () => {
  const issue = MockIssue({
    key: 'NW-12',
    type: 'Story',
    epic: { key: 'NW-100', summary: 'Supplier portal' },
  });
  const comment = MockIssueComment({
    id: '10',
    author: ana,
    body: 'We **agreed**: suppliers upload CSV only.',
    createdAt: NOW - 86_400_000,
  });

  it('from a comment: its words, author, time, and the comment as source', () => {
    expect(decisionDraft({ issue, comment, now: NOW })).toEqual({
      epicKey: 'NW-100',
      text: 'We agreed: suppliers upload CSV only.',
      decidedAt: NOW - 86_400_000,
      decidedBy: ana,
      source: { kind: 'comment', issueKey: 'NW-12', commentId: '10' },
    });
  });

  it('from text selected in it: the selection', () => {
    const draft = decisionDraft({
      issue,
      comment,
      text: '  suppliers upload CSV only ',
      now: NOW,
    });
    expect(draft).toMatchObject({ text: 'suppliers upload CSV only' });
  });

  it('from an issue: now, no one, the issue; on the epic itself, no source', () => {
    expect(decisionDraft({ issue, now: NOW })).toEqual({
      epicKey: 'NW-100',
      text: '',
      decidedAt: NOW,
      decidedBy: null,
      source: { kind: 'issue', issueKey: 'NW-12' },
    });
    const epic = MockIssue({ key: 'NW-100', type: 'Epic' });
    expect(decisionDraft({ issue: epic, now: NOW })).toMatchObject({
      epicKey: 'NW-100',
      source: null,
    });
  });

  it('has nowhere to go from an issue in no epic', () => {
    const loose = MockIssue({ key: 'NW-7', type: 'Task', epic: undefined });
    expect(decisionDraft({ issue: loose, now: NOW })).toEqual({
      error: 'NW-7 is in no epic: a decision is kept on an epic.',
    });
  });
});

describe('a decision’s day and line', () => {
  it('keeps its time on the same day, else that day’s noon', () => {
    expect(decidedOn(decisionDay(NOW), NOW)).toBe(NOW);
    expect(decidedOn('2026-11-03', NOW)).toBe(
      new Date(2026, 10, 3, 12).getTime(),
    );
    expect(decidedOn('', NOW)).toBe(NOW);
  });

  it('reads `12 Nov · Ana Pop`, the year when not this one', () => {
    // The day as the locale words it (`12 Nov`, `Nov 12`).
    const line = decisionMeta({ decidedAt: NOW, decidedBy: ana }, NOW);
    expect(line).toMatch(/12/);
    expect(line).toMatch(/ · Ana Pop$/);
    expect(line).not.toMatch(/2026/);
    const last = new Date(2025, 2, 4).getTime();
    expect(decisionMeta({ decidedAt: last, decidedBy: null }, NOW)).toMatch(
      /2025$/,
    );
  });

  it('checks its source', () => {
    expect(
      decisionSourceProblem({ kind: 'issue', issueKey: 'not a key' }),
    ).toBe('not a key isn’t an issue key.');
    expect(decisionSourceProblem(null)).toBeNull();
  });
});
