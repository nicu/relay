import { describe, expect, it } from 'vitest';
import { MockWorklogDraft } from '../../../test/mocks/models.mock';
import { MockDraftEvidence } from '../../../test/mocks/src/shared/timesheet.mock';
import { draftLanes } from '../timesheetDraft';

const at = (hour: number, minute = 0) =>
  new Date(2026, 5, 25, hour, minute).getTime();

describe('draftLanes', () => {
  it('spans the work day, wider for signals outside it', () => {
    const draft = MockWorklogDraft({
      evidence: [MockDraftEvidence({ at: at(7, 15) })],
    });
    const { lanes, axis, span } = draftLanes(draft, []);
    expect(axis.length).toBe(28);
    expect(axis.slice(0, 5)).toEqual(['07', null, null, null, '09']);
    expect(lanes[0].cells[0].level).toBe(4);
    expect(span).toEqual({ first: at(7, 15), last: at(7, 15) });
  });

  it('puts Jira first, then repositories by their place', () => {
    const commit = (repo: string) =>
      MockDraftEvidence({
        at: at(10),
        commit: { repo, sha: 'abc' },
      });
    const draft = MockWorklogDraft({
      evidence: [
        commit('api'),
        MockDraftEvidence({ at: at(11) }),
        commit('web'),
      ],
    });
    const { lanes } = draftLanes(draft, ['web', 'api']);
    expect(lanes.map((lane) => [lane.name, lane.tone])).toEqual([
      ['Jira', 'jira'],
      ['web', 's1'],
      ['api', 's2'],
    ]);
  });
});
