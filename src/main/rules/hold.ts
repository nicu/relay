// When desktop notifications wait (docs/settings.md → Notifications): quiet
// hours and the morning digest. Pure: the notifier (features/rules.ts) keeps
// the held queue and shows the summary once nothing holds any more.

import type { ClockTime, Preferences } from '../../shared/settings';

export type HoldReason = 'quiet' | 'digest';

/** A notification waiting for quiet hours or the digest to end. */
export interface HeldNotification {
  at: number;
  title: string;
  body?: string;
  issueKey?: string;
  reason: HoldReason;
}

const minutesOf = (time: ClockTime) => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

const at = (base: number, time: ClockTime, addDays = 0) => {
  const date = new Date(base);
  date.setDate(date.getDate() + addDays);
  const [hours, minutes] = time.split(':').map(Number);
  date.setHours(hours, minutes, 0, 0);
  return date.getTime();
};

/** Inside the quiet range (it may wrap past midnight), or a weekend day. */
export function inQuietHours(quiet: Preferences['quietHours'], now: number) {
  if (!quiet.enabled) return false;
  const date = new Date(now);
  const day = date.getDay();
  if (quiet.weekends && (day === 0 || day === 6)) return true;
  const minute = date.getHours() * 60 + date.getMinutes();
  const start = minutesOf(quiet.start);
  const end = minutesOf(quiet.end);
  if (start === end) return false;
  return start < end
    ? minute >= start && minute < end
    : minute >= start || minute < end;
}

/** The first digest time after `now`, if any day is chosen. */
export function nextDigest(digest: Preferences['digest'], now: number) {
  for (let ahead = 0; ahead <= 7; ahead++) {
    const slot = at(now, digest.at, ahead);
    if (slot > now && digest.days.includes(new Date(slot).getDay())) {
      return slot;
    }
  }
  return null;
}

/** The last digest time at or before `now`, if any day is chosen. */
function previousDigest(digest: Preferences['digest'], now: number) {
  for (let back = 0; back <= 7; back++) {
    const slot = at(now, digest.at, -back);
    if (slot <= now && digest.days.includes(new Date(slot).getDay())) {
      return slot;
    }
  }
  return null;
}

/**
 * From the end of working hours after the previous digest until the next
 * one: with a Mon–Fri 09:00 digest, Friday evening through the weekend
 * waits for Monday's.
 */
export function inDigestWindow(
  digest: Preferences['digest'],
  workingHours: Preferences['workingHours'],
  now: number,
) {
  if (!digest.enabled) return false;
  const previous = previousDigest(digest, now);
  if (previous === null) return false;
  let start = at(previous, workingHours.end);
  if (start <= previous) start = at(previous, workingHours.end, 1);
  return now >= start;
}

/**
 * The next time a hold may lift (quiet hours ending, a weekend's midnight,
 * the digest), or null when nothing can hold. The notifier checks again then.
 */
export function nextRelease(prefs: Preferences, now: number) {
  const times: number[] = [];
  const { quietHours: quiet, digest } = prefs;
  if (quiet.enabled) {
    const end = at(now, quiet.end);
    times.push(end > now ? end : at(now, quiet.end, 1));
    if (quiet.weekends) times.push(at(now, '00:00', 1));
  }
  if (digest.enabled) {
    const next = nextDigest(digest, now);
    if (next !== null) times.push(next);
  }
  return times.length > 0 ? Math.min(...times) : null;
}

/** Why a notification shown now would wait, or null to show it. */
export function holdReason(prefs: Preferences, now: number): HoldReason | null {
  if (inQuietHours(prefs.quietHours, now)) return 'quiet';
  if (inDigestWindow(prefs.digest, prefs.workingHours, now)) return 'digest';
  return null;
}
