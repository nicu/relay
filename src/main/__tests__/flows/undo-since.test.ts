// @vitest-environment node
// Several undo steps as one (docs/plans/notifications.md › Start work from
// the notification): a playbook run from a notification is undone whole,
// only while nothing came after it.

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

const off = (day: string) =>
  app!
    .store('app.preferences')
    .daysOff.some((range) => range.start <= day && day <= range.end);

describe('app.undoSince', { timeout: 20_000 }, () => {
  it('undoes the steps after the mark as one, keeping the one before', async () => {
    app = await createTestApp();
    await app.run('calendar.addDaysOff', { start: '2027-01-11' });
    await app.run('calendar.addDaysOff', { start: '2027-01-13' });
    await app.run('calendar.addDaysOff', { start: '2027-01-15' });
    const result = await app.run('app.undoSince', {
      after: 1,
      through: 3,
      label: 'Two days off',
    });
    expect(result).toEqual({ undone: 2 });
    expect(off('2027-01-11')).toBe(true);
    expect(off('2027-01-13')).toBe(false);
    expect(off('2027-01-15')).toBe(false);
    expect(app.store('app.toast')?.message).toBe('Undone: Two days off');
  });

  it('takes nothing back once something came after it', async () => {
    app = await createTestApp();
    await app.run('calendar.addDaysOff', { start: '2027-01-11' });
    await app.run('calendar.addDaysOff', { start: '2027-01-13' });
    const result = await app.run('app.undoSince', {
      after: 0,
      through: 1,
      label: 'A day off',
    });
    expect(result).toEqual({ undone: 0 });
    expect(off('2027-01-11')).toBe(true);
    expect(off('2027-01-13')).toBe(true);
  });
});
