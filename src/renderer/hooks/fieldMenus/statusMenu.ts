import { createElement } from 'react';
import type { IssueStatus } from '../../../shared/data/models';
import { movesUnknown, statusGroups } from '../../../shared/field-choices';
import { statusKind } from '../../../shared/workflow';
import { readIssueFields } from '../../data/useIssueDetails';
import { StatusIcon } from '../../primitives';
import { runCommand } from '../useCommands';
import type { MenuEntry } from '../useContextMenu';
import { note, nothing, type FieldMenu } from './fieldMenu';

/**
 * A move; what's left for a window is showing how it went: why it can't, or
 * the dialog for what its screen wants (required fields, a worklog).
 */
export async function moveIssue(key: string, statusId: string) {
  const outcome = await runCommand('issue.move', { key, statusId });
  if (outcome?.state === 'gone') {
    void runCommand('app.toast', {
      message: `${key}: Jira’s workflow no longer leads there from where it is`,
    });
  } else if (outcome?.state === 'asks') {
    void runCommand('issue.moveWithFields', {
      key,
      statusId,
      prepared: { to: outcome.to, asks: outcome.asks },
    });
  }
}

/**
 * Where it can move: Jira's transitions for it (read now when not known or
 * stale), the status it's in checked in its group. Never guessed: while a
 * status change waits for Jira, or when Jira can't be asked, the menu says
 * so instead. `only`: just those moves (a board drop's, into one column).
 */
export async function statusMenu(
  key: string,
  only?: (to: IssueStatus) => boolean,
): Promise<FieldMenu | null> {
  const [details, choices] = await Promise.all([
    readIssueFields(key),
    runCommand('issues.transitions', { key }),
  ]);
  if (!details || !choices) return null;
  const current = details.issue.status;
  const row = (to: IssueStatus): MenuEntry => {
    const now = to.id === current.id;
    return {
      label: to.name,
      lead: createElement(StatusIcon, { kind: statusKind(to) }),
      checked: now,
      run: now ? nothing : () => void moveIssue(key, to.id),
    };
  };
  return {
    entries:
      choices.state === 'ready'
        ? statusGroups(choices.moves, only).flatMap((group) => [
            { header: group.title },
            ...group.moves.map(row),
          ])
        : [
            row(current),
            { separator: true },
            note(movesUnknown(choices.state)),
          ],
    options: {
      label: `Move ${key} to`,
      // Once the waiting change lands (or is refused): the real moves.
      reload:
        choices.state === 'ready'
          ? undefined
          : async () => (await statusMenu(key, only))?.entries ?? null,
    },
  };
}
