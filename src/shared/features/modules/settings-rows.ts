// Settings › Features: a switch per feature module (docs/modules.md).

import { MODULES } from '../../modules';
import { settingRow } from '../../preferences';

export const MODULES_ROWS = MODULES.map((module, index) =>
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
);
