import type { CommandCall } from '../../shared/commands';
import type { SettingsInfo } from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { ClearDataContainer } from './ClearDataContainer';

/** A destructive row's question, answered in the modal's confirm dialog. */
export type SettingsConfirm = {
  title: string;
  detail: string;
  confirmLabel: string;
} & (
  | {
      /** What confirming runs: a command, with its params when it takes any (`mcp.removeClient { id }`). */
      call: CommandCall;
      clearData?: undefined;
    }
  | {
      /** Clear data: its own checklist dialog instead of a yes/no question. */
      clearData: true;
    }
);

/** The Settings modal's confirm dialog; Clear data has its own checklist. */
export function SettingsConfirmContainer({
  confirm,
  info,
  onDone,
}: {
  confirm: SettingsConfirm;
  info: SettingsInfo | undefined;
  onDone: () => void;
}) {
  if (confirm.clearData) {
    return <ClearDataContainer info={info} onDone={onDone} />;
  }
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
