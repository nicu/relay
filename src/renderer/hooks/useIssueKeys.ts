import type { KeyboardEvent } from 'react';
import {
  focusCommandForKeyPress,
  ISSUE_KEYS,
  viewCommandForKeyPress,
} from '../../shared/keymap';
import { runCommand } from './useCommands';
import { usePlatform } from './usePlatform';

/**
 * An issue's own keys while it has focus and no field does (its peek or
 * its page; docs/commands.md › Shortcut grammar): S, A, P, L its status,
 * assignee, priority and labels menus, I assign it to you, C a new issue.
 */
export function useIssueKeys(issueKey: string) {
  const { platform, keymap } = usePlatform();
  return (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    if (focusCommandForKeyPress(event, platform) === 'issues.create') {
      event.preventDefault();
      void runCommand('issues.create', undefined);
      return;
    }
    const id = viewCommandForKeyPress(event, platform, ISSUE_KEYS, keymap);
    if (!id) return;
    event.preventDefault();
    void runCommand(id as 'issues.changeStatus', { key: issueKey });
  };
}
