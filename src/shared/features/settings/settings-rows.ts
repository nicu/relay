// Settings › Data & privacy: the database, downloading Jira's copies again, and reset.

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
    id: 'data.downloadJiraAgain',
    label: 'Download Jira data again',
    description:
      'Clears the copies of Jira here (issues, comments, images, worklogs, activity) and syncs the last 31 days again. Your Inbox marks, drafts, chats and rules stay.',
    control: {
      type: 'danger',
      label: 'Download again…',
      command: 'settings.downloadJiraAgain',
      confirm:
        'Clear the copies of Jira data here and download them again? Issues older than 31 days come back with Fetch everything.',
    },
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
