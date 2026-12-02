import { Spinner, ToolButton } from '../primitives';
import type { StatusAction } from '../view-models/plugins';

/**
 * Plugins' buttons beside an issue's status (slot `issue.status`), the same
 * wherever the status shows: the chip's and Details' row. While its command
 * runs on the issue, the in-progress icon instead.
 */
export function StatusActionsPresenter({
  actions,
}: {
  actions: readonly StatusAction[];
}) {
  return actions.map((action) =>
    action.running ? (
      <Spinner
        key={action.command}
        testId={{
          id: 'issue-status-plugin-running',
          'data-command': action.command,
        }}
        label={`${action.title}…`}
        quiet
      />
    ) : (
      <ToolButton
        key={action.command}
        testId={{ id: 'issue-status-plugin', 'data-command': action.command }}
        icon={action.icon}
        label={action.title}
        size="sm"
        disabled={action.disabled}
        onClick={action.onRun}
      />
    ),
  );
}
