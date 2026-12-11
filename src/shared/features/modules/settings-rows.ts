// Settings › Features: a switch per feature module (docs/modules.md).

import { MODULES } from '../../modules';
import { settingRow } from '../../preferences';

export const MODULES_ROWS = [
  // How you'll use Relay, as setup asks after connecting (docs/modules.md ›
  // Roles): turns on what the roles chosen need.
  settingRow({
    section: 'features',
    group: 'features.roles',
    order: 10,
    id: 'features.roles',
    label: 'Choose by role',
    paletteLabel: 'Features › Choose by role',
    description:
      'Developer, contractor, tech lead, product owner: turn on what your work needs at once.',
    control: { type: 'button', label: 'Choose…', command: 'setup.chooseRoles' },
  }),
  ...MODULES.map((module, index) =>
    settingRow({
      section: 'features',
      group: 'features.modules',
      order: (index + 1) * 10,
      id: `features.${module.id}`,
      label: module.title,
      paletteLabel: `Features › ${module.title}`,
      description: module.description,
      control: { type: 'module', module: module.id },
    }),
  ),
];
