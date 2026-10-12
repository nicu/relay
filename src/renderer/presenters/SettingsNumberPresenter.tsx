import type { KeyboardEvent } from 'react';
import { SettingsNumberInput } from '../primitives';

/** A whole-number setting (a port). */
export function SettingsNumberPresenter({
  label,
  value,
  min,
  max,
  onChange,
  onBlur,
  onKeyDown,
}: {
  label: string;
  value: string;
  min: number;
  max: number;
  onChange: (value: string) => void;
  onBlur: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <SettingsNumberInput
      label={label}
      value={value}
      min={min}
      max={max}
      onChange={onChange}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
    />
  );
}
