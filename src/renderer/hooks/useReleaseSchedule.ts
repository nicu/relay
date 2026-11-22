import { useMemo } from 'react';
import type { ReleaseSchedule } from '../../shared/release-schedule';
import { useReleaseLanes } from '../data/useReleaseLanes';
import { useUpcomingReleases } from '../data/useUpcomingReleases';
import { useCalendarPrefs } from './useCalendarPrefs';

const NONE: ReleaseSchedule['releases'] = [];

/**
 * The upcoming releases as of `now`, with the user's working days: what
 * the Release grouping orders and dates its groups by, and each line's
 * Current for their marks.
 */
export function useReleaseSchedule(now: number): ReleaseSchedule {
  const releases = useUpcomingReleases().data ?? NONE;
  const known = useReleaseLanes().data;
  const { workingDays, daysOff } = useCalendarPrefs();
  return useMemo(
    () => ({ releases, known, now, calendar: { workingDays, daysOff } }),
    [releases, known, now, workingDays, daysOff],
  );
}
