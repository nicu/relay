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

export { runningFrom, shiftClock } from '../../shared/demo-clock';
