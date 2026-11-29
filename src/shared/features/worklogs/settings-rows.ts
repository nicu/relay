// Settings › Timesheet: how drafts share out a day.

import { formatMinutes } from '../../format';
import { settingRow } from '../../preferences';

export const WORKLOGS_ROWS = [
  settingRow({
    section: 'timesheet',
    group: 'timesheet.drafts',
    order: 10,
    id: 'timesheet.worklogStepMinutes',
    label: 'Worklog steps',
    description:
      'Time logged or changed here rounds up to a whole step, never past the working day; so do timesheet drafts. Worklogs already in Jira keep theirs.',
    control: {
      type: 'select',
      pref: 'worklogStepMinutes',
      options: [
        { label: 'Any minute', value: 1 },
        { label: formatMinutes(5), value: 5 },
        { label: formatMinutes(10), value: 10 },
        { label: formatMinutes(15), value: 15 },
        { label: formatMinutes(30), value: 30 },
      ],
    },
  }),
  settingRow({
    section: 'timesheet',
    group: 'timesheet.drafts',
    order: 20,
    id: 'timesheet.autoFitDrafts',
    label: 'Auto-fit drafts',
    description:
      'Moving or resizing a draft shares what’s left of its day among the drafts you haven’t changed. Drafts you changed stay as they are, even when you generate again.',
    control: { type: 'toggle', pref: 'autoFitDrafts' },
  }),
  settingRow({
    section: 'timesheet',
    group: 'timesheet.drafts',
    order: 30,
    id: 'timesheet.draftExcluded',
    label: 'Never draft time for',
    description:
      'Projects or issues, comma-separated: SUPPORT is every SUPPORT issue, PAY-12 just that one.',
    control: {
      type: 'text',
      pref: 'draftExcluded',
      placeholder: 'SUPPORT, PAY-12',
    },
  }),
  settingRow({
    section: 'timesheet',
    group: 'timesheet.drafts',
    order: 40,
    id: 'timesheet.draftIgnoredFields',
    label: 'Ignore changes to',
    description: 'Fields, comma-separated, whose changes are no signal.',
    control: {
      type: 'text',
      pref: 'draftIgnoredFields',
      placeholder: 'Rank, Sprint',
    },
  }),
];
