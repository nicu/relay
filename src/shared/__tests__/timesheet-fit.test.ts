import { describe, expect, it } from 'vitest';
import { MockActivitySignal } from '../../test/mocks/src/shared/activity.mock';
import { dayStart, HOUR_MS } from '../calendar';
import { fitDay, generateDrafts, type FitDraft } from '../timesheet';

const DAY = '2026-10-20';
const at = (hours: number) => dayStart(DAY) + hours * HOUR_MS;
const H = 3600;
const day = { day: DAY, dayHours: 8, stepMinutes: 15, workFrom: 9 };

const draft = (
  id: string,
  from: number,
  hours: number,
  pinned = false,
): FitDraft => ({ id, startedAt: at(from), seconds: hours * H, pinned });

describe('fitDay (Auto-fit Drafts)', () => {
  it('shares what a longer draft leaves among the others, by their lengths, one after another', () => {
    // A was 2h and is now 4h: B (4h) and C (2h) share the 4h left, 2:1.
    const fits = fitDay({
      ...day,
      drafts: [draft('a', 9, 4, true), draft('b', 11, 4), draft('c', 15, 2)],
      logged: [],
    });
    expect(fits).toEqual([
      { id: 'b', startedAt: at(13), seconds: 2.75 * H },
      { id: 'c', startedAt: at(15.75), seconds: 1.25 * H },
    ]);
  });

  it('fills a shorter draft’s gap, in whole steps', () => {
    const fits = fitDay({
      ...day,
      drafts: [draft('a', 9, 1, true), draft('b', 11, 3), draft('c', 14, 2)],
      logged: [],
    });
    expect(fits.map((f) => f.seconds / H)).toEqual([4.25, 2.75]);
    expect(fits[0].startedAt).toBe(at(10));
    const total = fits.reduce((sum, f) => sum + f.seconds, 0) + H;
    expect(total).toBe(8 * H);
  });

  it('fills the stretch between fixed blocks, and gives the open end the rest', () => {
    // a set 9–10, b set 14–16: x fills 10–14 whatever it was; y gets the
    // 2h left after 16.
    const fits = fitDay({
      ...day,
      drafts: [
        draft('a', 9, 1, true),
        draft('x', 10, 1),
        draft('b', 14, 2, true),
        draft('y', 16, 1),
      ],
      logged: [],
    });
    // y already has the 1h left: unchanged, so not answered.
    expect(fits).toEqual([{ id: 'x', startedAt: at(10), seconds: 4 * H }]);
  });

  it('works around logged time and other drafts the user set', () => {
    const fits = fitDay({
      ...day,
      drafts: [
        draft('a', 9, 2, true),
        draft('b', 14, 1, true),
        draft('c', 11, 2),
      ],
      logged: [{ startedAt: at(11), seconds: 2 * H }],
    });
    // c starts in the logged time: it moves to the stretch after it, 13–14.
    expect(fits).toEqual([{ id: 'c', startedAt: at(13), seconds: 1 * H }]);
  });

  it('passes a draft a stretch has no room for on to the next', () => {
    // 9:00–9:15 holds one step: x stays, y goes after the set block.
    const fits = fitDay({
      ...day,
      drafts: [
        draft('x', 9, 0.25),
        draft('y', 9.1, 0.5),
        draft('a', 9.25, 2, true),
      ],
      logged: [],
    });
    expect(fits).toEqual([
      { id: 'y', startedAt: at(11.25), seconds: 5.75 * H },
    ]);
  });

  it('drops a draft left without a step', () => {
    const fits = fitDay({
      ...day,
      drafts: [draft('a', 9, 8, true), draft('b', 17, 1)],
      logged: [],
    });
    expect(fits).toEqual([{ id: 'b', startedAt: at(17), seconds: 0 }]);
  });

  it('answers nothing when the day already fits, or every draft is set', () => {
    expect(
      fitDay({
        ...day,
        drafts: [draft('a', 9, 4, true), draft('b', 13, 4)],
        logged: [],
      }),
    ).toEqual([]);
    expect(
      fitDay({ ...day, drafts: [draft('a', 9, 2, true)], logged: [] }),
    ).toEqual([]);
  });

  it('leaves other days’ drafts alone', () => {
    const fits = fitDay({
      ...day,
      drafts: [
        draft('a', 9, 1, true),
        { id: 'z', startedAt: at(24 + 9), seconds: H },
      ],
      logged: [],
    });
    expect(fits).toEqual([]);
  });
});

describe('generateDrafts with drafts the user set', () => {
  const signal = (key: string, hours: number) =>
    MockActivitySignal({
      id: `${key}-${hours}`,
      at: at(hours),
      kind: 'comment',
      issueKey: key,
    });

  it('keeps their time and gives their issue nothing more that day', () => {
    const plans = generateDrafts({
      days: [DAY],
      isWorkingDay: () => true,
      ...day,
      signals: [signal('PAY-1', 10), signal('PAY-2', 11)],
      logged: [],
      kept: [{ issueKey: 'PAY-1', startedAt: at(9), seconds: 3 * H }],
      canCarry: () => false,
    });
    expect(plans.map((p) => [p.issueKey, p.startedAt, p.seconds])).toEqual([
      ['PAY-2', at(12), 5 * H],
    ]);
  });
});
