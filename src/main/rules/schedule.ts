// When summary rules run. Pure: the caller holds the timer and the clock
// (features/rules.ts), so what's due reads the same from anywhere.

import type { Rule } from '../../shared/rules/model';

/**
 * The scheduler's longest sleep: a backstop for what moves a slot without
 * telling it (the clock or time zone changing, a timer late after sleep).
 */
const MAX_SLEEP = 60 * 60_000;
/** A slot older than this when first noticed was missed while the app was closed. */
const LATE = 2 * 60_000;

/** The latest time at or before `now` that a summary rule's slot comes. */
export function lastSlot(days: number[], at: string, now: number) {
  const [hours, minutes] = at.split(':').map(Number);
  for (let back = 0; back <= 7; back++) {
    const date = new Date(now);
    date.setDate(date.getDate() - back);
    date.setHours(hours, minutes, 0, 0);
    if (days.includes(date.getDay()) && date.getTime() <= now) {
      return date.getTime();
    }
  }
  return null;
}

/** The first time after `now` that a summary rule's slot comes. */
export function nextSlot(days: number[], at: string, now: number) {
  const [hours, minutes] = at.split(':').map(Number);
  for (let ahead = 0; ahead <= 7; ahead++) {
    const date = new Date(now);
    date.setDate(date.getDate() + ahead);
    date.setHours(hours, minutes, 0, 0);
    if (days.includes(date.getDay()) && date.getTime() > now) {
      return date.getTime();
    }
  }
  return null;
}

/**
 * The summary rules due at `now`, from `stored` (when each last ran):
 * `last` is what to store next, `late` whether a slot was missed while the
 * app was closed or the computer slept.
 */
export function dueSummaries(
  rules: Rule[],
  stored: Record<string, number>,
  now: number,
) {
  const last = { ...stored };
  const due: string[] = [];
  let late = false;
  // Forget deleted rules.
  for (const id of Object.keys(last)) {
    if (!rules.some((rule) => rule.id === id)) delete last[id];
  }
  for (const rule of rules) {
    // A rule turned off starts again from its next slot, not a catch-up.
    if (!rule.enabled) {
      if (last[rule.id] !== undefined) last[rule.id] = now;
      continue;
    }
    const { when } = rule;
    if (when.kind !== 'summary') {
      delete last[rule.id];
      continue;
    }
    const slot = lastSlot(when.days, when.at, now);
    if (slot === null) continue;
    if (last[rule.id] === undefined) {
      // A rule seen for the first time starts from its next slot.
      last[rule.id] = now;
    } else if (slot > last[rule.id]) {
      due.push(rule.id);
      if (now - slot > LATE) late = true;
      last[rule.id] = now;
    }
  }
  return { last, due, late };
}

/** When to look again: the earliest summary slot or `release`, within an hour. */
export function nextWake(rules: Rule[], now: number, release: number | null) {
  let next = now + MAX_SLEEP;
  for (const rule of rules) {
    if (!rule.enabled || rule.when.kind !== 'summary') continue;
    const slot = nextSlot(rule.when.days, rule.when.at, now);
    if (slot !== null) next = Math.min(next, slot);
  }
  return release === null ? next : Math.min(next, release);
}
