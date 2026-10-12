import type { SettingsInfo } from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import { RuleConfirmPresenter } from '../presenters/RuleConfirmPresenter';
import { ClearDataContainer } from './ClearDataContainer';
import type { SettingsConfirm } from './SettingsRowContainer';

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
    <RuleConfirmPresenter
      title={confirm.title}
      detail={confirm.detail}
      confirmLabel={confirm.confirmLabel}
      onCancel={onDone}
      onConfirm={() => {
        void runCommand(confirm.command, confirm.params as never);
        onDone();
      }}
    />
  );
}
