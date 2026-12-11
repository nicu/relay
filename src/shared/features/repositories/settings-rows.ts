// Settings › Repositories: the linked clones, reading their code, commit
// emails and branch names.

import { settingRow } from '../../preferences';

export const REPOSITORIES_ROWS = [
  settingRow({
    section: 'repositories',
    group: 'repositories.linked',
    order: 10,
    id: 'repositories.repos',
    label: 'Repositories',
    paletteLabel: 'Linked repositories',
    description:
      'Activity and timesheet drafts read your commits in them; the Assistant reads their code (with several, a chat about an issue reads the ones whose branches or commits name it, or asks which).',
    control: { type: 'repos' },
  }),
  settingRow({
    section: 'repositories',
    group: 'repositories.linked',
    order: 20,
    id: 'repositories.useCode',
    label: 'Assistant reads their code',
    paletteLabel: 'Assistant: use code from repositories',
    description:
      'Answers and drafts may read branches, commits and files linked to the issue. Off, a new chat starts without its Code chip.',
    control: { type: 'toggle', pref: 'useCode' },
    // Nothing to read, nor commits to find, until one is linked.
    shownWhen: 'repositories',
  }),
  settingRow({
    section: 'repositories',
    group: 'repositories.linked',
    order: 30,
    id: 'repositories.commitEmails',
    label: 'Your commit emails',
    paletteLabel: 'Commit emails',
    description:
      'Comma-separated. Your commits are the ones by these or by the repository’s git user.email; git’s config stays as it is.',
    control: {
      type: 'text',
      pref: 'commitEmails',
      placeholder: 'you@company.com',
    },
    shownWhen: 'repositories',
  }),
  settingRow({
    section: 'repositories',
    group: 'repositories.linked',
    order: 40,
    id: 'repositories.branchName',
    label: 'Branch name',
    description:
      'What “Copy branch name” makes from an issue: its title in lower case with dashes.',
    control: {
      type: 'select',
      pref: 'branchName',
      options: [
        { label: 'PAY-123-fix-refunds', value: '{key}-{title}' },
        {
          label: 'bug/PAY-123-fix-refunds',
          value: '{type}/{key}-{title}',
        },
        { label: 'PAY-123', value: '{key}' },
      ],
    },
  }),
];
