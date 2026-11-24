import { COMMANDS } from '../../shared/commands';
import {
  PLAYBOOK_TRIGGERS,
  toggledTrigger,
  triggersOf,
  type PlaybookTrigger,
} from '../../shared/playbooks';
import { DEFAULT_PREFERENCES } from '../../shared/settings';
import type { MenuEntry } from './useContextMenu';
import { runCommand, useCommandHandler } from './useCommands';
import { useStore } from './useStore';

/** Each trigger's ⌘K command, whose title its menu row shows. */
const TOGGLE_COMMANDS = {
  branch: 'playbooks.toggleBranchTrigger',
  merge: 'playbooks.toggleMergeTrigger',
} as const satisfies Record<PlaybookTrigger, string>;

/**
 * What git offers each playbook for (docs/plans/playbooks.md › Triggers):
 * a new branch, a merge. Each flip runs `playbooks.setTrigger`; ⌘K's
 * Offer on a New Branch / on a Merge act on `current`, the open playbook.
 */
export function usePlaybookTriggers(current: string | undefined) {
  const prefs = useStore('app.preferences') ?? DEFAULT_PREFERENCES;

  const toggle = (trigger: PlaybookTrigger, id: string) =>
    void runCommand('playbooks.setTrigger', toggledTrigger(prefs, trigger, id));

  useCommandHandler(
    TOGGLE_COMMANDS.branch,
    () => current && toggle('branch', current),
    !!current,
  );
  useCommandHandler(
    TOGGLE_COMMANDS.merge,
    () => current && toggle('merge', current),
    !!current,
  );

  /** A menu's rows for one playbook, each ticked while it's offered. */
  const entries = (id: string): MenuEntry[] => {
    const on = triggersOf(prefs, id);
    return PLAYBOOK_TRIGGERS.map((trigger) => ({
      label: COMMANDS[TOGGLE_COMMANDS[trigger]].title,
      checked: on.includes(trigger),
      run: () => toggle(trigger, id),
    }));
  };

  return {
    /** The triggers offering this playbook. */
    of: (id: string) => triggersOf(prefs, id),
    toggle,
    entries,
  };
}
