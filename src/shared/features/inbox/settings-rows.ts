// Settings › Notifications: what notifies, and when it waits.

import { settingRow } from '../../preferences';

export const INBOX_ROWS = [
  settingRow({
    section: 'notifications',
    group: 'notifications.desktop',
    order: 10,
    id: 'notifications.notifyFor',
    label: 'Notify for',
    description:
      'Inbox items: whatever reaches Inbox, and rules with a Notify action.',
    control: {
      type: 'select',
      pref: 'notifyFor',
      options: [
        { label: 'Inbox items', value: 'inbox' },
        { label: 'Only notify rules', value: 'rules' },
        { label: 'Nothing', value: 'off' },
      ],
    },
  }),
  settingRow({
    section: 'notifications',
    group: 'notifications.desktop',
    order: 20,
    id: 'notifications.sound',
    label: 'Sound',
    control: {
      type: 'select',
      pref: 'sound',
      options: [
        { label: 'Off', value: 'off' },
        { label: 'Subtle', value: 'subtle' },
        { label: 'Default', value: 'default' },
      ],
    },
  }),
  settingRow({
    section: 'notifications',
    group: 'notifications.desktop',
    order: 30,
    id: 'notifications.quietHours',
    label: 'Quiet hours',
    description: 'Notifications wait, then arrive as one summary.',
    control: { type: 'quiet-hours', pref: 'quietHours' },
  }),
  settingRow({
    section: 'notifications',
    group: 'notifications.desktop',
    order: 40,
    id: 'notifications.digest',
    label: 'Morning digest',
    description: 'One summary instead of overnight pings.',
    control: { type: 'schedule', pref: 'digest' },
  }),
];
