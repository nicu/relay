import { runRowCommand } from '../hooks/settingsCommands';
import { revealLabel } from '../../shared/window-frame';
import { usePlatform } from '../hooks/usePlatform';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsRowPresenter } from '../presenters/SettingsRowPresenter';
import {
  CLEAR_DATA_CONFIRM,
  dangerConfirm,
  describedWith,
  detailText,
  type SettingsRowOf,
} from '../view-models/settingsPage';

/** The Keyboard page's editor: it fills its page; a search hit points there. */
export function SettingsShortcutsRowContainer(
  props: SettingsRowOf<'shortcuts'>,
) {
  const { searching, onShowSection } = props;
  return (
    <SettingsRowPresenter {...props}>
      {searching && (
        <SettingsActionsPresenter
          actions={[
            { label: 'Show', onClick: () => onShowSection('keyboard') },
          ]}
        />
      )}
    </SettingsRowPresenter>
  );
}

/** Opens the Licenses page. */
export function SettingsLicensesRowContainer(props: SettingsRowOf<'licenses'>) {
  return (
    <SettingsRowPresenter {...props}>
      <SettingsActionsPresenter
        actions={[
          { label: 'Show', onClick: () => props.onShowSection('licenses') },
        ]}
      />
    </SettingsRowPresenter>
  );
}

/** Runs a command, with a live value beside its description. */
export function SettingsButtonRowContainer(props: SettingsRowOf<'button'>) {
  const { row, control, info } = props;
  const { platform } = usePlatform();
  return (
    <SettingsRowPresenter
      {...props}
      description={describedWith(
        row.description,
        detailText(control.detail, info),
      )}
    >
      <SettingsActionsPresenter
        actions={[
          {
            label:
              control.label === 'reveal'
                ? revealLabel(platform)
                : control.label,
            onClick: () => void runRowCommand(control.command),
          },
        ]}
      />
    </SettingsRowPresenter>
  );
}

/** A command that can't be taken back: it asks first. */
export function SettingsDangerRowContainer(props: SettingsRowOf<'danger'>) {
  const { row, control, onConfirm } = props;
  return (
    <SettingsRowPresenter {...props}>
      <SettingsActionsPresenter
        actions={[
          {
            label: control.label,
            danger: true,
            onClick: () => onConfirm(dangerConfirm(row.label, control)),
          },
        ]}
      />
    </SettingsRowPresenter>
  );
}

/** Clear data…: its checklist, then `settings.clearData`. */
export function SettingsClearDataRowContainer(
  props: SettingsRowOf<'clear-data'>,
) {
  return (
    <SettingsRowPresenter {...props}>
      <SettingsActionsPresenter
        actions={[
          {
            label: 'Clear data…',
            danger: true,
            onClick: () => props.onConfirm(CLEAR_DATA_CONFIRM),
          },
        ]}
      />
    </SettingsRowPresenter>
  );
}
