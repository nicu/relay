import { Button, Text, type IconName } from '../primitives';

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
      {value && (
        <Text testId="settings-actions-value" variant="detailMuted">
          {value}
        </Text>
      )}
      {actions.map((action) => (
        <Button
          testId={{ id: 'settings-action', 'data-action-label': action.label }}
          key={action.label}
          size="control"
          variant={action.danger ? 'raisedDanger' : 'raised'}
          icon={action.icon}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      ))}
    </>
  );
}
