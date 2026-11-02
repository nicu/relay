import { describe, expect, it } from 'vitest';
import { MockWorklogDraft } from '../../test/mocks/models.mock';
import { MockDraftEvidence } from '../../test/mocks/src/shared/timesheet.mock';
import {
  draftKindLabel,
  draftKinds,
  draftsStale,
  draftSummary,
} from '../timesheet';

const status = (at: number, label: string) =>
  MockDraftEvidence({ kind: 'status', at, label });
const commit = (at: number, branch?: string) =>
  MockDraftEvidence({
    kind: 'commit',
    at,
    label: 'Fix',
    commit: { repo: 'web', sha: 'abc', ...(branch ? { branch } : {}) },
  });

describe('draftSummary', () => {
  it('counts signals by kind, commits first', () => {
    const draft = MockWorklogDraft({
      evidence: [status(1, 'a'), commit(2), status(3, 'b')],
    });
    expect(draftSummary(draft)).toBe('1 commit, 2 status moves');
  });
});

describe('draftKinds', () => {
  it('groups by kind, commits first, each in time order', () => {
    const late = status(5, 'late');
    const early = status(1, 'early');
    const draft = MockWorklogDraft({ evidence: [late, commit(3), early] });
    const kinds = draftKinds(draft);
    expect(kinds.map((group) => group.kind)).toEqual(['commit', 'status']);
    expect(kinds[1].signals).toEqual([early, late]);
  });
});

describe('draftKindLabel', () => {
  it('says where status moves ended', () => {
    expect(
      draftKindLabel({
        kind: 'status',
        signals: [
          status(1, 'To Do → In Progress'),
          status(2, 'In Progress → Done'),
        ],
      }),
    ).toBe('2 status moves → Done');
  });

  it('names the branch commits share, and none when they differ', () => {
    expect(
      draftKindLabel({
        kind: 'commit',
        signals: [commit(1, 'b'), commit(2, 'b')],
      }),
    ).toBe('2 commits on b');
    expect(
      draftKindLabel({
        kind: 'commit',
        signals: [commit(1, 'a'), commit(2, 'b')],
      }),
    ).toBe('2 commits');
  });

  it('counts any other kind', () => {
    const comment = MockDraftEvidence({ kind: 'comment' });
    expect(
      draftKindLabel({ kind: 'comment', signals: [comment, comment] }),
    ).toBe('2 comments');
  });
});

describe('draftsStale', () => {
  it('says what changed as a sentence', () => {
    expect(
      draftsStale({ signals: [], logged: {} }, { signals: ['a'], logged: {} }),
    ).toBe('1 new signal since these drafts were made.');
  });
});
