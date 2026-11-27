import type { HeaderViews } from '../view-models/issuesView';
import { runCommand } from './useCommands';

/** What the Automation page shows: one of its three lists. */
export type AutomationView = 'rules' | 'playbooks' | 'skills';

const OPTIONS: { value: AutomationView; label: string }[] = [
  { value: 'rules', label: 'Rules' },
  { value: 'playbooks', label: 'Playbooks' },
  { value: 'skills', label: 'Skills' },
];

const GO = {
  rules: 'nav.rules',
  playbooks: 'nav.playbooks',
  skills: 'nav.skills',
} as const;

/**
 * The Automation page's header switch, `Rules | Playbooks | Skills`, the
 * same on each view's header: one page, three lists, each with its editor
 * in the right panel.
 */
export function useAutomationViews(value: AutomationView): HeaderViews {
  return {
    testId: 'automation-views',
    options: OPTIONS,
    value,
    onChange: (view) => void runCommand(GO[view as AutomationView], undefined),
  };
}
