import type { CommandCall } from '../../shared/commands';
import { runCommand } from '../hooks/useCommands';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';

/** A destructive row's question, answered in the modal's confirm dialog. */
export type SettingsConfirm = {
  title: string;
  detail: string;
  confirmLabel: string;
  /** What confirming runs: a command, with its params when it takes any (`mcp.removeClient { id }`). */
  call: CommandCall;
};

/** The Settings modal's confirm dialog. */
export function SettingsConfirmContainer({
  confirm,
  onDone,
}: {
  confirm: SettingsConfirm;
  onDone: () => void;
}) {
  return (
    <ConfirmPresenter
      title={confirm.title}
      detail={confirm.detail}
      confirmLabel={confirm.confirmLabel}
      onCancel={onDone}
      onConfirm={() => {
        void runCommand(confirm.call.id, confirm.call.params);
        onDone();
      }}
    />
  );
}
