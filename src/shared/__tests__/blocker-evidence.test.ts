import { describe, expect, it } from 'vitest';
import { blockersDone, waitingOnTeam } from '../blocker-evidence';
import type { WorkCalendar } from '../calendar';

const DAY = 86_400_000;
// A Friday, noon local time.
const NOW = new Date(2026, 10, 13, 12).getTime();
const ago = (days: number) => NOW - days * DAY;
const calendar: WorkCalendar = { workingDays: [1, 2, 3, 4, 5], daysOff: [] };

describe('blockersDone', () => {
  it('says when its one blocker moved to Done', () => {
    const found = blockersDone(
      [{ key: 'NW-209', projectKey: 'NW', done: true, doneAt: ago(0.1) }],
      NOW,
      calendar,
    );
    expect(found?.evidence).toEqual({
      text: 'Its blocker NW-209 moved to Done today',
      keys: ['NW-209'],
    });
    expect(found?.days).toBeLessThan(1);
  });

  it('names every blocker once all are done', () => {
    const found = blockersDone(
      [
        { key: 'APP-49', projectKey: 'APP', done: true, doneAt: ago(3) },
        { key: 'NW-201', projectKey: 'NW', done: true, doneAt: ago(1) },
      ],
      NOW,
      calendar,
    );
    expect(found?.evidence.text).toBe(
      'Both blockers (APP-49, NW-201) are Done; NW-201 yesterday',
    );
    expect(found?.doneAt).toBe(ago(1));
  });

  it('is null while anything still blocks it, or nothing says when', () => {
    expect(
      blockersDone(
        [
          { key: 'A-1', projectKey: 'A', done: true, doneAt: ago(1) },
          { key: 'A-2', projectKey: 'A', done: false },
        ],
        NOW,
        calendar,
      ),
    ).toBeNull();
    expect(
      blockersDone(
        [{ key: 'A-1', projectKey: 'A', done: true }],
        NOW,
        calendar,
      ),
    ).toBeNull();
    expect(blockersDone([], NOW, calendar)).toBeNull();
  });
});

describe('waitingOnTeam', () => {
  it('names the other project’s blocker unchanged the longest', () => {
    const found = waitingOnTeam(
      'NW',
      [
        { key: 'NW-3', projectKey: 'NW', done: false, movedAt: ago(30) },
        { key: 'PLAT-88', projectKey: 'PLAT', done: false, movedAt: ago(11) },
        { key: 'PLAT-90', projectKey: 'PLAT', done: false, movedAt: ago(2) },
        { key: 'PLAT-91', projectKey: 'PLAT', done: true, movedAt: ago(40) },
      ],
      NOW,
      calendar,
      ago(30),
    );
    expect(found).toMatchObject({
      key: 'PLAT-88',
      days: 9,
      atLeast: false,
      evidence: {
        text: 'Blocked by PLAT-88 (PLAT), unchanged 9 working days',
        keys: ['PLAT-88'],
      },
    });
  });

  it('reads no stored move as unchanged at least since history was kept', () => {
    const found = waitingOnTeam(
      'NW',
      [{ key: 'PLAT-88', projectKey: 'PLAT', done: false }],
      NOW,
      calendar,
      ago(7),
    );
    expect(found?.evidence.text).toBe(
      'Blocked by PLAT-88 (PLAT), unchanged 5+ working days',
    );
  });

  it('is null for its own project’s blockers, or one moved today', () => {
    expect(
      waitingOnTeam(
        'NW',
        [{ key: 'NW-3', projectKey: 'NW', done: false, movedAt: ago(9) }],
        NOW,
        calendar,
        ago(30),
      ),
    ).toBeNull();
    expect(
      waitingOnTeam(
        'NW',
        [{ key: 'PLAT-1', projectKey: 'PLAT', done: false, movedAt: ago(0.1) }],
        NOW,
        calendar,
        ago(30),
      ),
    ).toBeNull();
  });
});
