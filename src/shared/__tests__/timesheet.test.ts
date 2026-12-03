import { describe, expect, it } from 'vitest';
import { MockWorklog, MockWorklogDraft } from '../../test/mocks/models.mock';
import { MockDraftEvidence } from '../../test/mocks/src/shared/timesheet.mock';
import {
  draftKindLabel,
  draftKinds,
  draftsStale,
  draftSummary,
  timeTotals,
} from '../timesheet';
import { dayStart, monthDays, WORK_WEEK } from '../calendar';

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

describe('timeTotals', () => {
  // December 2026: 23 weekdays; 24 and 25 off, and a Saturday in the range.
  const calendar = {
    workingDays: WORK_WEEK,
    daysOff: [{ start: '2026-12-24', end: '2026-12-26' }],
  };
  const at = (day: string, hour = 9) => dayStart(day) + hour * 3_600_000;

  it('takes days off out of the target, and adds drafts to what is logged', () => {
    const totals = timeTotals({
      days: monthDays('2026-12-01'),
      calendar,
      dayHours: 8,
      logged: [
        MockWorklog({
          startedAt: at('2026-12-01'),
          seconds: 6 * 3600,
          epic: { key: 'NW-1', summary: 'Order tracking' },
        }),
        MockWorklog({ startedAt: at('2026-12-02'), seconds: 2 * 3600 }),
        // Another month's: not counted.
        MockWorklog({ startedAt: at('2026-11-30'), seconds: 8 * 3600 }),
      ],
      drafts: [
        MockWorklogDraft({ startedAt: at('2026-12-02', 11), seconds: 5400 }),
      ],
    });
    expect(totals).toEqual({
      workdays: 23,
      daysOff: 2,
      target: 21 * 8 * 3600,
      logged: 8 * 3600,
      drafted: 5400,
      drafts: 1,
      total: 8 * 3600 + 5400,
      // By epic, the most first; no epic as ''.
      epics: [
        { key: 'NW-1', name: 'Order tracking', logged: 6 * 3600, drafted: 0 },
        { key: '', name: '', logged: 2 * 3600, drafted: 5400 },
      ],
    });
  });

  it('owes nothing on a day off', () => {
    const totals = timeTotals({
      days: ['2026-12-24'],
      calendar,
      dayHours: 8,
      logged: [],
      drafts: [],
    });
    expect(totals.target).toBe(0);
    expect(totals.daysOff).toBe(1);
  });
});
