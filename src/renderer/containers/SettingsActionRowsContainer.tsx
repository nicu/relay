import { runCommand } from '../hooks/useCommands';
import { runRowCommand } from '../hooks/settingsCommands';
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

/** The Search page's reference: it fills its page; a search hit points there. */
export function SettingsOperatorsRowContainer(
  props: SettingsRowOf<'search-operators'>,
) {
  const { searching, onShowSection } = props;
  return (
    <SettingsRowPresenter {...props}>
      {searching && (
        <SettingsActionsPresenter
          actions={[{ label: 'Show', onClick: () => onShowSection('search') }]}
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
  const { row, control, info, now } = props;
  return (
    <SettingsRowPresenter
      {...props}
      description={describedWith(
        row.description,
        detailText(control.detail, info, now),
      )}
    >
      <SettingsActionsPresenter
        actions={[
          {
            label: control.label,
            onClick: () => void runRowCommand(control.command),
          },
        ]}
      />
    </SettingsRowPresenter>
  );
}

/** Several commands in one row. */
export function SettingsButtonsRowContainer(props: SettingsRowOf<'buttons'>) {
  const { row, control, info, now } = props;
  return (
    <SettingsRowPresenter
      {...props}
      description={describedWith(
        row.description,
        detailText(control.detail, info, now),
      )}
    >
      <SettingsActionsPresenter
        actions={control.buttons.map((button) => ({
          label: button.label,
          onClick: () => void runRowCommand(button.command),
        }))}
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

/** Leaves Settings for a page. */
export function SettingsLinkRowContainer(props: SettingsRowOf<'link'>) {
  const { control, onClose } = props;
  return (
    <SettingsRowPresenter {...props}>
      <SettingsActionsPresenter
        actions={[
          {
            label: control.label,
            icon: 'arrow-up-right',
            onClick: () => {
              void runCommand('nav.open', { page: control.page });
              onClose();
            },
          },
        ]}
      />
    </SettingsRowPresenter>
  );
}

/** A live value, to read. */
export function SettingsValueRowContainer(props: SettingsRowOf<'value'>) {
  const { control, info, now } = props;
  return (
    <SettingsRowPresenter {...props}>
      <SettingsActionsPresenter value={detailText(control.detail, info, now)} />
    </SettingsRowPresenter>
  );
}
