// Choose projects… (`projects.choose`): every project with a box, ticked
// while it shows in the sidebar, under Show all and Hide all. A checklist
// menu, as View › Columns is: a box changes it and the menu stays open.

import { iconLead } from './menuLeads';
import type { ProjectArrangement } from '../../shared/projects';
import type { MenuEntry } from '../hooks/useContextMenu';

export interface ProjectChoice {
  key: string;
  name: string;
}

/** The checklist's rows, by name, for the arrangement as it is now. */
export function projectChooserRows(
  projects: readonly ProjectChoice[],
  { hidden }: ProjectArrangement,
  setHidden: (keys: string[], hidden: boolean) => void,
): MenuEntry[] {
  const sorted = [...projects].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: 'base' }),
  );
  const keys = sorted.map((project) => project.key);
  const anyHidden = keys.some((key) => hidden.includes(key));
  const anyShown = keys.some((key) => !hidden.includes(key));
  return [
    {
      label: 'Show all',
      testId: 'menu-item-projects-show-all',
      enabled: anyHidden,
      run: () => setHidden(keys, false),
    },
    {
      label: 'Hide all',
      testId: 'menu-item-projects-hide-all',
      enabled: anyShown,
      run: () => setHidden(keys, true),
    },
    { separator: true },
    ...sorted.map((project): MenuEntry => {
      const shown = !hidden.includes(project.key);
      const flip = () => setHidden([project.key], shown);
      return {
        label: project.name,
        lead: iconLead('board'),
        meta: project.key === project.name ? undefined : project.key,
        metaMono: true,
        testId: `menu-item-project-${project.key}`,
        checked: shown,
        toggle: flip,
        run: flip,
      };
    }),
  ];
}
