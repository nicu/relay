// The demo's clock (RELAY_DEMO_NOW): main's starts at a fixed moment and
// runs on from there (main/demo/clock.ts), and each window follows it
// (renderer/demoClock.ts), so the demo lives on the same days in both.
// Pure: it swaps the `Date` of the scope it's given.

/**
 * A clock that reads `start` now and goes on at the pace of `real`: the
 * demo's main (below) and the fake Jira of the Guide's shots (e2e/fake-jira/)
 * keep the same time this way.
 */
export function runningFrom(start: number, real: () => number = Date.now) {
  const offset = real() - start;
  return () => real() - offset;
}

/**
 * Replaces `scope.Date` with one whose "now" started at `start` when this
 * ran and goes on at the real pace: timers, ages and order all still hold.
 * Dates made from a value are untouched.
 */
export function shiftClock(start: number, scope: { Date: DateConstructor }) {
  const Real = scope.Date;
  const now = runningFrom(start, () => Real.now());
  class Shifted extends Real {
    constructor(...args: unknown[]) {
      if (args.length === 0) super(now());
      else super(...(args as [string | number | Date]));
    }
    static override now() {
      return now();
    }
  }
  scope.Date = Shifted as DateConstructor;
}
