import { Switch } from '../primitives';

/** An on/off setting. */
export function SettingsTogglePresenter({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return <Switch label={label} checked={checked} onChange={onChange} />;
}
