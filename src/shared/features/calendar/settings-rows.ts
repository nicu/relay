// Settings › Schedule: the week, working time and days off.

import { DAY_NAMES } from '../../calendar';
import { formatMinutes } from '../../format';
import { settingRow } from '../../preferences';

export const CALENDAR_ROWS = [
  settingRow({
    section: 'schedule',
    group: 'schedule.week',
    order: 10,
    id: 'schedule.weekStartsOn',
    label: 'Week starts on',
    description: 'Used by the Timesheet and worklog totals.',
    control: {
      type: 'select',
      pref: 'weekStartsOn',
      options: [1, 0, 6].map((d) => ({
        label: DAY_NAMES[d],
        value: d,
      })),
    },
  }),
  settingRow({
    section: 'schedule',
    group: 'schedule.week',
    order: 20,
    id: 'schedule.timeFormat',
    label: 'Time format',
    control: {
      type: 'segmented',
      pref: 'timeFormat',
      options: [
        { label: '24h', value: '24h' },
        { label: '12h', value: '12h' },
      ],
    },
  }),
  settingRow({
    section: 'schedule',
    group: 'schedule.workingTime',
    order: 10,
    id: 'schedule.workingDays',
    label: 'Working days',
    description: 'The days of the week you work.',
    control: { type: 'weekdays', pref: 'workingDays' },
  }),
  settingRow({
    section: 'schedule',
    group: 'schedule.workingTime',
    order: 20,
    id: 'schedule.workingHours',
    label: 'Working hours',
    description: 'Gaps outside these hours are never suggested.',
    control: { type: 'time-range', pref: 'workingHours' },
  }),
  settingRow({
    section: 'schedule',
    group: 'schedule.workingTime',
    order: 30,
    id: 'schedule.breakMinutes',
    label: 'Break',
    description:
      'Taken within working hours; the rest is a working day, the Timesheet’s target and the rules’ working day.',
    control: {
      type: 'select',
      pref: 'breakMinutes',
      options: [
        { label: 'None', value: 0 },
        { label: formatMinutes(30), value: 30 },
        { label: formatMinutes(45), value: 45 },
        { label: formatMinutes(60), value: 60 },
        { label: formatMinutes(90), value: 90 },
      ],
    },
  }),
  settingRow({
    section: 'schedule',
    group: 'schedule.daysOff',
    order: 10,
    id: 'schedule.daysOff',
    label: 'Days off',
    description: 'Holidays and leave: not working days.',
    control: { type: 'days-off', pref: 'daysOff' },
  }),
  settingRow({
    section: 'schedule',
    group: 'schedule.daysOff',
    order: 20,
    id: 'schedule.calendarFeed',
    label: 'Calendar feed',
    description:
      'Your calendar’s private iCal address (Google: Secret address in iCal format; Outlook: a published calendar’s ICS link). Days it shows you out of office are days off; read hourly and when you Refresh.',
    control: { type: 'calendar-feed' },
  }),
];
