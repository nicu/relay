// @vitest-environment node
// Days off from the Timesheet (docs/plans/timesheet-steps.md › Phase 2):
// marked and unmarked by command, an undo step from a window, none from
// main (MCP, automation).

import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp, type TestApp } from '../../../test/app';

vi.mock('electron', () => import('../../../test/electron'));

let app: TestApp | undefined;
afterEach(() => app?.close());

const DAY = '2027-01-12';
const daysOff = () => app!.store('app.preferences').daysOff;
const has = (day: string) =>
  daysOff().some((off) => off.start <= day && day <= off.end);

describe('days off by command', { timeout: 20_000 }, () => {
  it('marks a day off from a window, and undo makes it a working day again', async () => {
    app = await createTestApp();
    await app.run('calendar.addDaysOff', { start: DAY });
    expect(has(DAY)).toBe(true);
    await app.run('app.undo');
    expect(has(DAY)).toBe(false);
    await app.run('app.redo');
    expect(has(DAY)).toBe(true);
  });

  it('takes a day out of a range, and undo puts the range back whole', async () => {
    app = await createTestApp();
    await app.run('calendar.addDaysOff', {
      start: '2027-01-11',
      end: '2027-01-15',
    });
    await app.run('calendar.removeDaysOff', { start: '2027-01-13' });
    expect(has('2027-01-13')).toBe(false);
    expect(has('2027-01-12')).toBe(true);
    expect(has('2027-01-14')).toBe(true);
    await app.run('app.undo');
    expect(has('2027-01-13')).toBe(true);
  });

  it('changes them from main with no undo step, as MCP would', async () => {
    app = await createTestApp();
    await app.runInMain('calendar.addDaysOff', { start: DAY });
    expect(has(DAY)).toBe(true);
    expect(app.store('app.undo').canUndo).toBe(false);
  });

  it('sets them from an MCP client, and makes them working days again', async () => {
    app = await createTestApp();
    const marked = await app.mcp('set_days_off', {
      start: '2027-02-01',
      end: '2027-02-03',
    });
    expect(marked.ok).toBe(true);
    expect(has('2027-02-02')).toBe(true);
    await app.mcp('set_days_off', { start: '2027-02-02', off: false });
    expect(has('2027-02-02')).toBe(false);
    expect(has('2027-02-03')).toBe(true);
  });
});
