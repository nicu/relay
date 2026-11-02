// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { demoNow, shiftClock } from '../clock';

describe('demoNow', () => {
  it('reads a local date and time', () => {
    expect(demoNow('2026-10-28T10:30')).toBe(
      new Date(2026, 9, 28, 10, 30).getTime(),
    );
  });

  it('takes nothing else', () => {
    expect(demoNow(undefined)).toBeNull();
    expect(demoNow('')).toBeNull();
    expect(demoNow('yesterday')).toBeNull();
    expect(demoNow('2026-10-28')).toBeNull();
    expect(demoNow('2026-13-45T99:99')).toBeNull();
  });
});

describe('shiftClock', () => {
  it('starts now at the moment given and runs on from it', () => {
    const scope = { Date };
    const start = new Date(2026, 9, 28, 10, 30).getTime();
    shiftClock(start, scope);
    const first = scope.Date.now();
    expect(first - start).toBeGreaterThanOrEqual(0);
    expect(first - start).toBeLessThan(1000);
    expect(new scope.Date().getTime() - start).toBeLessThan(1000);
    expect(new scope.Date() instanceof Date).toBe(true);
  });

  it('leaves dates made from a value alone', () => {
    const scope = { Date };
    shiftClock(0, scope);
    expect(new scope.Date(5).getTime()).toBe(5);
    expect(new scope.Date('2026-01-02T00:00:00Z').toISOString()).toBe(
      '2026-01-02T00:00:00.000Z',
    );
  });
});
