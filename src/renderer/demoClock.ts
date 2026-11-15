// The demo's clock in this window (RELAY_DEMO_NOW): main's runs from a
// fixed moment (main/demo/clock.ts); the window follows it from its first
// script, so "today" is the demo's day here too (My work's handover, ages,
// the Timesheet's week). A clock already there (the Guide's shots hold the
// window's at the same moment) is left alone.

import { shiftClock } from '../shared/demo-clock';

const demoNow = window.relay.frame.demoNow;
if (demoNow !== undefined && Math.abs(Date.now() - demoNow) > 60_000)
  shiftClock(demoNow, globalThis);
