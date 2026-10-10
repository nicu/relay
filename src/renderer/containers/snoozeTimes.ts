import { addDays, isoDate, parseIsoDate } from '../../shared/calendar';
import type { SnoozeOption } from '../presenters/SnoozeMenuPresenter';

const timeOnly = new Intl.DateTimeFormat(undefined, {
  hour: '2-digit',
  minute: '2-digit',
});
const dayAndTime = new Intl.DateTimeFormat(undefined, {
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
});
const shortDay = new Intl.DateTimeFormat(undefined, {
  day: 'numeric',
  month: 'short',
});

/** 09:00 on a local ISO date. */
const nineOn = (day: string) => parseIsoDate(day).getTime() + 9 * 3600 * 1000;

/**
 * Later today, Tomorrow 9:00, Monday 9:00 and Next sprint. "Next sprint" has
 * no sprint data to go on yet, so it is the Monday after next at 09:00
 * (two-week sprints starting on Mondays).
 */
export function snoozeTimes(
  now: number,
  pick: (until: number) => void,
): SnoozeOption[] {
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
      meta: timeOnly.format(laterToday),
      onSelect: () => pick(laterToday.getTime()),
    });
  }
  const tomorrow = nineOn(addDays(today, 1));
  times.push({
    id: 'tomorrow',
    label: 'Tomorrow',
    meta: dayAndTime.format(tomorrow),
    onSelect: () => pick(tomorrow),
  });
  const weekday = parseIsoDate(today).getDay();
  const mondayDay = addDays(today, (8 - weekday) % 7 || 7);
  const monday = nineOn(mondayDay);
  times.push({
    id: 'monday',
    label: 'Monday',
    meta: timeOnly.format(monday),
    onSelect: () => pick(monday),
  });
  const nextSprint = nineOn(addDays(mondayDay, 7));
  times.push({
    id: 'sprint',
    label: 'Next sprint',
    meta: shortDay.format(nextSprint),
    onSelect: () => pick(nextSprint),
  });
  return times;
}
