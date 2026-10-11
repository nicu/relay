import { Segmented } from '../primitives';

/** A one-of setting with a few short options, all visible. */
export function SettingsSegmentedPresenter({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <Segmented
      variant="labels"
      label={label}
      options={options}
      value={value}
      onChange={onChange}
    />
  );
}
