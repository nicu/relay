import { Button, Text, type IconName } from '../primitives';

export interface SettingsAction {
  label: string;
  danger?: boolean;
  /** Trailing glyph (a link's arrow). */
  icon?: IconName;
  disabled?: boolean;
  /** Tooltip (why it's disabled). */
  title?: string;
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
      {value && <Text variant="detailMuted">{value}</Text>}
      {actions.map((action) => (
        <Button
          key={action.label}
          size="control"
          variant={action.danger ? 'raisedDanger' : 'raised'}
          icon={action.icon}
          disabled={action.disabled}
          title={action.title}
          onClick={action.onClick}
        >
          {action.label}
        </Button>
      ))}
    </>
  );
}
