import { SettingsButton, SettingsValue, type IconName } from '../primitives';

export interface SettingsAction {
  label: string;
  danger?: boolean;
  /** Trailing glyph (a link's arrow). */
  icon?: IconName;
  onClick: () => void;
}

/** A row's buttons (one, several, destructive, a link), after a quiet value. */
export function SettingsActionsPresenter({
  value,
  actions = [],
}: {
  value?: string;
  actions?: SettingsAction[];
}) {
  return (
    <>
      {value && <SettingsValue>{value}</SettingsValue>}
      {actions.map((action) => (
        <SettingsButton
          key={action.label}
          variant={action.danger ? 'danger' : 'default'}
          icon={action.icon}
          onClick={action.onClick}
        >
          {action.label}
        </SettingsButton>
      ))}
    </>
  );
}
