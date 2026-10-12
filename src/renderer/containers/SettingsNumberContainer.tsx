import { useEffect, useState } from 'react';
import type { PreferenceKey } from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import { SettingsNumberPresenter } from '../presenters/SettingsNumberPresenter';

/**
 * A whole-number preference, saved on blur or Enter and clamped to its
 * range; Esc or a non-number goes back to the saved value.
 */
export function SettingsNumberContainer({
  label,
  pref,
  value,
  min,
  max,
}: {
  label: string;
  pref: PreferenceKey;
  value: number;
  min: number;
  max: number;
}) {
  const [draft, setDraft] = useState(String(value));

  // A change from elsewhere (reset) shows.
  useEffect(() => setDraft(String(value)), [value]);

  const save = () => {
    const parsed = Number.parseInt(draft.trim(), 10);
    if (!Number.isFinite(parsed)) {
      setDraft(String(value));
      return;
    }
    const next = Math.min(max, Math.max(min, parsed));
    setDraft(String(next));
    if (next !== value)
      void runCommand('settings.set', { key: pref, value: next });
  };

  return (
    <SettingsNumberPresenter
      label={label}
      value={draft}
      min={min}
      max={max}
      onChange={(next) => setDraft(next.replace(/[^\d]/g, ''))}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          save();
        } else if (event.key === 'Escape' && draft !== String(value)) {
          // Only the edit is cancelled; the modal stays open.
          event.preventDefault();
          event.stopPropagation();
          setDraft(String(value));
        }
      }}
    />
  );
}
