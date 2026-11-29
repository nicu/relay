// Settings › Data & privacy: the database, what's kept, clearing and reset.

import { formatDays } from '../../format';
import { settingRow } from '../../preferences';

export const SETTINGS_ROWS = [
  settingRow({
    section: 'data',
    group: 'data.storage',
    order: 10,
    id: 'data.database',
    paletteLabel: 'Local database',
    label: 'Local database',
    control: {
      type: 'button',
      label: 'reveal',
      command: 'settings.showDatabase',
      detail: 'dbSize',
    },
  }),
  settingRow({
    section: 'data',
    group: 'data.storage',
    order: 20,
    id: 'data.keepDays',
    label: 'Keep history for',
    description:
      'Done issues, activity, rule runs and unviewed images. Inbox items stay until you clear them.',
    control: {
      type: 'select',
      pref: 'keepDays',
      options: [7, 14, 30, 90].map((n) => ({
        label: formatDays(n),
        value: n,
      })),
    },
  }),
  settingRow({
    section: 'data',
    group: 'data.storage',
    order: 40,
    id: 'data.clearData',
    label: 'Clear data',
    description:
      'Pick what to clear: copies of Jira data download again; your own data is gone.',
    control: { type: 'clear-data' },
  }),
  settingRow({
    section: 'data',
    group: 'data.reset',
    order: 10,
    id: 'data.reset',
    label: 'Reset all settings',
    description: 'Keeps your Jira connection and rules.',
    control: {
      type: 'danger',
      label: 'Reset…',
      command: 'settings.reset',
      confirm:
        'Reset every setting to its default? Your Jira connection and rules stay.',
    },
  }),
  settingRow({
    section: 'data',
    group: 'data.reset',
    order: 20,
    id: 'data.removeAll',
    label: 'Sign out and remove all data',
    control: {
      type: 'danger',
      label: 'Remove…',
      command: 'settings.removeAllData',
      confirm:
        'Sign out of Jira and delete this account’s local data, rules and settings? Other accounts’ data stays.',
    },
  }),
];
