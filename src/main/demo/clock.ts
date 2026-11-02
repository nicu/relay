// RELAY_DEMO_NOW (only with RELAY_DEMO): main's clock starts at a fixed
// moment and runs on from there, so the demo is seeded and lives on the same
// days every run, and the Guide's shots don't move with the day they're taken
// (e2e/guides/). Electron-free.

/** The moment `value` names (local time, `2026-10-28T10:30`), or null. */
export function demoNow(value: string | undefined): number | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(value))
    return null;
  const at = new Date(value).getTime();
  return Number.isNaN(at) ? null : at;
}

/**
 * Replaces `scope.Date` with one whose "now" started at `start` when this
 * ran and goes on at the real pace: timers, ages and order all still hold.
 * Dates made from a value are untouched.
 */
export function shiftClock(start: number, scope: { Date: DateConstructor }) {
  const Real = scope.Date;
  const offset = Real.now() - start;
  const now = () => Real.now() - offset;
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
