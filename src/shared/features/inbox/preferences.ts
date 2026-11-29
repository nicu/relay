// When the app may interrupt (Settings › Notifications): what notifies, its
// sound, quiet hours and the morning digest.

import {
  bool,
  days,
  isTime,
  oneOf,
  preference,
  range,
  type ClockTime,
  type TimeRange,
} from '../../preferences';

/** What shows a desktop notification (`notifyFor`). */
export type NotifyFor = 'inbox' | 'rules' | 'off';

type QuietHours = TimeRange & { enabled: boolean; weekends: boolean };
type Digest = { enabled: boolean; days: number[]; at: ClockTime };

export const INBOX_PREFERENCES = {
  /**
   * What shows a desktop notification: what reaches Inbox (and rules that
   * say Notify), only rules that say Notify, or nothing.
   */
  notifyFor: preference<NotifyFor>({
    default: 'inbox',
    scope: 'account',
    // `notifications: false` (before Notify for) reads as Nothing.
    read: (value, { stored, fallback }) =>
      value === undefined && stored.notifications === false
        ? 'off'
        : oneOf(value, ['inbox', 'rules', 'off'], fallback),
  }),
  sound: preference<'off' | 'subtle' | 'default'>({
    default: 'subtle',
    scope: 'account',
    read: (value, { fallback }) =>
      oneOf(value, ['off', 'subtle', 'default'], fallback),
  }),
  quietHours: preference<QuietHours>({
    default: { enabled: false, start: '19:00', end: '08:30', weekends: true },
    scope: 'account',
    read: (value, { fallback }) => {
      const quiet = (value ?? {}) as Partial<QuietHours>;
      return {
        ...range(quiet, fallback),
        enabled: bool(quiet.enabled, fallback.enabled),
        weekends: bool(quiet.weekends, fallback.weekends),
      };
    },
  }),
  digest: preference<Digest>({
    default: { enabled: false, days: [1, 2, 3, 4, 5], at: '09:00' },
    scope: 'account',
    read: (value, { fallback }) => {
      const digest = (value ?? {}) as Partial<Digest>;
      return {
        enabled: bool(digest.enabled, fallback.enabled),
        days: days(digest.days, fallback.days),
        at: isTime(digest.at) ? digest.at : fallback.at,
      };
    },
  }),
};
