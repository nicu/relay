import {
  addDays,
  clockHours,
  isoDate,
  parseIsoDate,
} from '../../shared/calendar';
import { formatClock, type TimeFormat } from '../../shared/format';
import { DEFAULT_PREFERENCES, type ClockTime } from '../../shared/settings';
import type { MenuEntry } from '../hooks/useContextMenu';

export interface SnoozeOption {
  id: string;
  label: string;
  meta?: string;
  onSelect: () => void;
}

/** What the snooze times follow; pass `useStore('app.preferences')`. */
export interface SnoozePrefs {
  timeFormat: TimeFormat;
  workingHours: { start: ClockTime };
}

const shortDay = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

/**
 * Later today, Tomorrow and Monday at the start of the work day, and Next
 * sprint. "Next sprint" has no sprint data to go on yet, so it is the Monday
 * after next at the start of the work day (two-week sprints starting on
 * Mondays).
 */
export function snoozeTimes(
  now: number,
  pick: (until: number) => void,
  prefs: SnoozePrefs = DEFAULT_PREFERENCES,
): SnoozeOption[] {
  const { timeFormat } = prefs;
  const workStart = clockHours(prefs.workingHours.start);
  /** The start of the work day on a local ISO date. */
  const workStartOn = (day: string) => {
    const date = parseIsoDate(day);
    date.setHours(0, Math.round(workStart * 60), 0, 0);
    return date.getTime();
  };
  const today = isoDate(new Date(now));
  const times: SnoozeOption[] = [];
  // 16:00 today; later in the afternoon, three hours from now if still today.
  const laterToday = new Date(now);
  if (laterToday.getHours() < 15) {
    laterToday.setHours(16, 0, 0, 0);
  } else {
    laterToday.setTime(now + 3 * 3600 * 1000);
    laterToday.setMinutes(0, 0, 0);
  }
  if (isoDate(laterToday) === today) {
    times.push({
      id: 'later',
      label: 'Later today',
      meta: formatClock(laterToday, timeFormat),
      onSelect: () => pick(laterToday.getTime()),
    });
  }
  const tomorrow = workStartOn(addDays(today, 1));
  times.push({
    id: 'tomorrow',
    label: 'Tomorrow',
    meta: formatClock(tomorrow, timeFormat, { weekday: true }),
    onSelect: () => pick(tomorrow),
  });
  const weekday = parseIsoDate(today).getDay();
  const mondayDay = addDays(today, (8 - weekday) % 7 || 7);
  const monday = workStartOn(mondayDay);
  times.push({
    id: 'monday',
    label: 'Monday',
    meta: formatClock(monday, timeFormat),
    onSelect: () => pick(monday),
  });
  const nextSprint = workStartOn(addDays(mondayDay, 7));
  times.push({
    id: 'sprint',
    label: 'Next sprint',
    meta: shortDay.format(nextSprint),
    onSelect: () => pick(nextSprint),
  });
  return times;
}

/**
 * The snooze menu shared by the detail header, the bulk bar and the H key:
 * `title`, the times, then "Or until something changes" (pass conditions only
 * when there is exactly one target).
 */
export function snoozeMenu(
  title: string,
  times: SnoozeOption[],
  conditions: SnoozeOption[] = [],
): MenuEntry[] {
  const entry = (option: SnoozeOption): MenuEntry => ({
    label: option.meta ? `${option.label} · ${option.meta}` : option.label,
    run: option.onSelect,
  });
  return [
    { header: title },
    ...times.map(entry),
    ...(conditions.length > 0
      ? [
          { separator: true } as const,
          { header: 'Or until something changes' },
          ...conditions.map(entry),
        ]
      : []),
  ];
}
