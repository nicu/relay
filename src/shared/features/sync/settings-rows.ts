// Settings › Jira: the account, and how often Jira is read.

import { formatMinutes } from '../../format';
import { settingRow } from '../../preferences';

export const SYNC_ROWS = [
  settingRow({
    section: 'jira',
    group: 'jira.account',
    order: 10,
    id: 'jira.account',
    paletteLabel: 'Jira account',
    label: 'Account',
    control: { type: 'account' },
  }),
  settingRow({
    section: 'jira',
    group: 'jira.sync',
    order: 10,
    id: 'jira.syncEvery',
    paletteLabel: 'Sync every (cache interval)',
    label: 'Sync every',
    description:
      'How long Jira data stays cached. Pages, menus and searches ask Jira only for what’s older, and a failed read waits as long; Refresh reads it now. Notifications can come this late.',
    control: {
      type: 'select',
      pref: 'syncEveryMinutes',
      options: [5, 15, 30, 60].map((n) => ({
        label: formatMinutes(n),
        value: n,
      })),
    },
  }),
  settingRow({
    section: 'jira',
    group: 'jira.sync',
    order: 20,
    id: 'jira.syncOnWake',
    label: 'Sync when the computer wakes',
    control: { type: 'toggle', pref: 'syncOnWake' },
  }),
];
