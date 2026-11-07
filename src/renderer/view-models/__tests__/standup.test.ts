import { describe, expect, it } from 'vitest';
import { MockIssue } from '../../../test/mocks/models.mock';
import type { Standup, StandupLine } from '../../../shared/standup';
import type { DraftEvidence } from '../../../shared/timesheet';
import { standupGroups, standupReason, standupTag } from '../standup';

const evidence = (
  kind: DraftEvidence['kind'],
  at: number,
  extra: Partial<DraftEvidence> = {},
): DraftEvidence => ({
  id: `e${at}`,
  kind,
  at,
  label: 'x',
  weight: 1,
  ...extra,
});

const line = (key: string, extra: Partial<StandupLine> = {}): StandupLine => ({
  issueKey: key,
  activity: 'inProgress',
  summary: `${key} summary`,
  said: '',
  evidence: [],
  ...extra,
});

const standup = (extra: Partial<Standup> = {}): Standup => ({
  date: '2026-11-10',
  previous: '2026-11-09',
  yesterday: [],
  today: [],
  blockers: [],
  ...extra,
});

const issues = (...keys: string[]) => keys.map((key) => MockIssue({ key }));

describe('standupGroups', () => {
  it('has the three sections, each issue once: Blockers, else Yesterday, else Today', () => {
    const groups = standupGroups(
      standup({
        yesterday: [line('NW-1'), line('NW-2')],
        today: [line('NW-1'), line('NW-3'), line('NW-2')],
        blockers: [line('NW-2', { activity: 'blocked' })],
      }),
      issues('NW-1', 'NW-2', 'NW-3'),
    );
    expect(
      groups.map((g) => [g.id, g.title, g.issues.map((i) => i.key)]),
    ).toEqual([
      ['standup:yesterday', 'Yesterday', ['NW-1']],
      ['standup:today', 'Today', ['NW-3']],
      ['standup:blockers', 'Blockers', ['NW-2']],
    ]);
  });

  it('keeps empty sections, and leaves out what the filters left out', () => {
    const groups = standupGroups(
      standup({ yesterday: [line('NW-1'), line('NW-2')] }),
      issues('NW-2'),
    );
    expect(groups.map((g) => g.issues.map((i) => i.key))).toEqual([
      ['NW-2'],
      [],
      [],
    ]);
  });

  it('says where carried lines come from', () => {
    const [yesterday] = standupGroups(
      standup({ carriedFrom: '2026-11-05', yesterday: [line('NW-1')] }),
      issues('NW-1'),
    );
    expect(yesterday.detail).toMatch(/^carried from /);
  });
});

describe('standupTag', () => {
  it('is the activity, in its tone', () => {
    expect(standupTag(line('A-1', { activity: 'worked' }))).toEqual({
      label: 'Worked on',
      tone: 'sel',
    });
    expect(standupTag(line('A-1', { activity: 'finished' })).tone).toBe('ok');
    expect(standupTag(line('A-1', { activity: 'raised' })).tone).toBe('rev');
    expect(standupTag(line('A-1', { activity: 'blocked' })).tone).toBe('bad');
  });
});

describe('standupReason', () => {
  it('leads with the activity, then what it rests on, the time last', () => {
    const worked = line('NW-1', {
      activity: 'worked',
      seconds: 5400,
      evidence: [
        evidence('status', 1),
        evidence('status', 2),
        evidence('commit', 3, {
          commit: { repo: 'web', sha: 'a', branch: 'b' },
        }),
        evidence('worklog', 4),
      ],
    });
    expect(standupReason(worked)).toEqual({
      lead: 'Worked on:',
      text: '1 commit, 2 status moves · 1h 30m',
    });
  });

  it('says where an issue stands when nothing was done on it', () => {
    expect(standupReason(line('NW-2', { said: 'In Progress' }))).toEqual({
      lead: 'In progress:',
      text: 'In Progress',
    });
    expect(
      standupReason(
        line('NW-3', { activity: 'blocked', said: 'Blocked by NW-9' }),
      ),
    ).toEqual({ lead: 'Blocked:', text: 'Blocked by NW-9' });
  });
});
