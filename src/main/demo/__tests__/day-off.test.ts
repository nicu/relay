// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { handoverAbsence } from '../../../shared/handover';
import { testDatabase } from '../../../test/db';
import { createSettings } from '../../db/settings';

vi.mock('electron', () => ({ app: {}, net: {}, session: {} }));
const { placeDemoDayOff } = await import('../seed');

const daysOff = (settings: ReturnType<typeof createSettings>) =>
  settings.get('account.preferences')?.daysOff ?? [];

describe('the demo’s day off', () => {
  it('is the next working day, so today is the day before one', () => {
    const settings = createSettings(testDatabase());
    // The seed's (the repository, the holiday): this account's own.
    settings.set('account.preferences', {});
    // A Thursday: Friday is off.
    placeDemoDayOff(settings, '2026-11-19');
    expect(daysOff(settings)).toEqual([
      { start: '2026-11-20', end: '2026-11-20' },
    ]);
    expect(
      handoverAbsence('2026-11-19', {
        workingDays: [1, 2, 3, 4, 5],
        daysOff: daysOff(settings),
      }),
    ).toMatchObject({ start: '2026-11-20', back: '2026-11-23' });
  });

  it('skips the weekend, and moves on with the date, keeping days off of yours', () => {
    const settings = createSettings(testDatabase());
    settings.set('account.preferences', {
      daysOff: [{ start: '2026-12-24', end: '2026-12-24' }],
    });
    // A Friday: Monday is off.
    placeDemoDayOff(settings, '2026-11-20');
    expect(daysOff(settings)).toContainEqual({
      start: '2026-11-23',
      end: '2026-11-23',
    });
    // Opened again on Tuesday: Wednesday now, Monday's gone, yours kept.
    placeDemoDayOff(settings, '2026-11-24');
    expect(daysOff(settings)).toHaveLength(2);
    expect(daysOff(settings)).toEqual(
      expect.arrayContaining([
        { start: '2026-12-24', end: '2026-12-24' },
        { start: '2026-11-25', end: '2026-11-25' },
      ]),
    );
  });

  it('leaves an earlier version’s database alone, its preferences still app-wide', () => {
    const settings = createSettings(testDatabase());
    placeDemoDayOff(settings, '2026-11-19');
    expect(settings.get('account.preferences')).toBeUndefined();
  });
});
