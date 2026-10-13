// Snooze menus: the default times with their labels, and the native menu
// built from them.

import {
  clockHours,
  snoozeSlots,
  type SnoozeSlot,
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

/** A slot's meta: its time, Tomorrow with its weekday, Next sprint its date. */
function slotMeta(slot: SnoozeSlot, timeFormat: TimeFormat) {
  switch (slot.id) {
    case 'tomorrow':
      return formatClock(slot.until, timeFormat, { weekday: true });
    case 'sprint':
      return shortDay.format(slot.until);
    default:
      return formatClock(slot.until, timeFormat);
  }
}

/** The default snooze times (`snoozeSlots`) as options that `pick` their end. */
export function snoozeTimes(
  now: number,
  pick: (until: number) => void,
  prefs: SnoozePrefs = DEFAULT_PREFERENCES,
): SnoozeOption[] {
  return snoozeSlots(now, clockHours(prefs.workingHours.start)).map((slot) => ({
    id: slot.id,
    label: slot.label,
    meta: slotMeta(slot, prefs.timeFormat),
    onSelect: () => pick(slot.until),
  }));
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
