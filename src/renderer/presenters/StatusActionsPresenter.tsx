import { ToolButton } from '../primitives';
import type { StatusAction } from '../view-models/plugins';

/**
 * Plugins' buttons beside an issue's status (slot `issue.status`), the same
 * wherever the status shows: the chip's and Details' row. While its command
 * runs on the issue, the button stays, disabled: the status's own mark shows
 * each move waiting for Jira, so no second spinner.
 */
export function StatusActionsPresenter({
  actions,
  size = 'sm',
}: {
  actions: readonly StatusAction[];
  /** `pill` beside Details' status pill; `sm` beside a chip. */
  size?: 'sm' | 'pill';
}) {
  return actions.map((action) => (
    <ToolButton
      key={action.command}
      testId={{
        id: 'issue-status-plugin',
        'data-command': action.command,
        'data-running': action.running ? 'true' : undefined,
      }}
      icon={action.icon}
      label={action.running ? `${action.title}…` : action.title}
      size={size}
      disabled={action.disabled || action.running}
      onClick={action.onRun}
    />
  ));
}
