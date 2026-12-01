import { describe, expect, it } from 'vitest';
import { MockWorklogDraft } from '../../../test/mocks/models.mock';
import { MockDraftEvidence } from '../../../test/mocks/src/shared/timesheet.mock';
import { acceptScope, draftLanes, draftStepTool } from '../timesheetDraft';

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

describe('acceptScope', () => {
  const draft = (id: string, timer?: { runningSince: number | null }) =>
    MockWorklogDraft({
      id,
      timer: timer ? { held: 60, ...timer } : undefined,
    });
  const inView = [
    draft('draft-1'),
    draft('draft-2'),
    draft('timer-1', { runningSince: null }),
    draft('timer-2', { runningSince: 5 }),
  ];

  it('names all in view when nothing is selected', () => {
    const scope = acceptScope(inView, new Set(), 'Week of Nov 9');
    expect(scope.accept).toEqual({
      ids: ['draft-1', 'draft-2', 'timer-1'],
      label: 'Accept all 3 in Week of Nov 9',
    });
    expect(scope.discard.label).toBe('Discard all 2 drafts in Week of Nov 9');
  });

  it('names the selection when there is one, never all', () => {
    const scope = acceptScope(
      inView,
      new Set(['draft-1', 'timer-1']),
      'Week of Nov 9',
    );
    expect(scope.accept.label).toBe('Accept 2 selected');
    expect(scope.discard).toEqual({
      ids: ['draft-1'],
      label: 'Discard 1 selected draft',
    });
  });
});

describe('draftStepTool', () => {
  const WHERE = 'Week of 30 Nov';
  const draft = (id: string) => MockWorklogDraft({ id, timer: undefined });
  const timer = (id: string, runningSince: number | null) =>
    MockWorklogDraft({ id, timer: { held: 600, runningSince } });

  it('creates drafts when nothing in view can be accepted', () => {
    for (const inView of [[], [timer('t', Date.now())]])
      expect(
        draftStepTool(acceptScope(inView, new Set(), WHERE), WHERE),
      ).toMatchObject({
        id: 'create-drafts',
        label: 'Create drafts',
        title: 'Create drafts for Week of 30 Nov',
        command: 'timesheet.generate',
      });
  });

  it('accepts what is in view once there is something, stopped timers too', () => {
    const inView = [draft('a'), draft('b'), timer('t', null)];
    expect(
      draftStepTool(acceptScope(inView, new Set(), WHERE), WHERE),
    ).toMatchObject({
      id: 'accept-drafts',
      label: 'Accept 3',
      title: 'Accept all 3 in Week of 30 Nov',
      command: 'timesheet.acceptAllDrafts',
    });
  });

  it('accepts the selection when there is one', () => {
    const inView = [draft('a'), draft('b'), draft('c')];
    expect(
      draftStepTool(acceptScope(inView, new Set(['a', 'c']), WHERE), WHERE)
        .label,
    ).toBe('Accept 2 selected');
  });
});
