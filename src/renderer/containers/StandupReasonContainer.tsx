import type { StandupLine } from '../../shared/standup';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { usePlatform } from '../hooks/usePlatform';
import { useSignalEntries } from '../hooks/useSignalEntries';
import { IssueReasonPresenter } from '../presenters/IssueReasonPresenter';
import { GhostButton } from '../primitives';
import { standupReason } from '../view-models/standup';

/**
 * A standup line over its issue in the Activity page's side panel, as a
 * timesheet draft's is: `Worked on: 2 commits, 7 status moves · 4h 30m`,
 * and Signals (`standup.signals`), the drafts' menu of each signal by kind.
 */
export function StandupReasonContainer({ line }: { line: StandupLine }) {
  const { shortcutFor } = usePlatform();
  const menu = useMenuButton();
  const signalEntries = useSignalEntries();
  const count = line.evidence.length;
  const reason = standupReason(line);

  useCommandHandler(
    'standup.signals',
    () =>
      void menu.show(signalEntries(line.issueKey, line.evidence), {
        label: 'Signals',
      }),
    count > 0,
  );

  return (
    <IssueReasonPresenter
      reason={{
        lead: reason.lead,
        text: reason.text,
        ...(count > 0
          ? {
              end: (
                <GhostButton
                  label="Signals"
                  popup="menu"
                  pressed={menu.open}
                  shortcut={shortcutFor('standup.signals')}
                  buttonRef={menu.buttonRef}
                  onClick={() => void runCommand('standup.signals', undefined)}
                />
              ),
            }
          : {}),
      }}
    />
  );
}
