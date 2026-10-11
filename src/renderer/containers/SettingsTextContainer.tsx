import { useEffect, useRef, useState } from 'react';
import type { PreferenceKey } from '../../shared/settings';
import { runCommand } from '../hooks/useCommands';
import { SettingsTextPresenter } from '../presenters/SettingsTextPresenter';

const SAVE_AFTER_MS = 500;

/** A text preference, saved a moment after typing stops (and on blur). */
export function SettingsTextContainer({
  label,
  pref,
  value,
  placeholder,
}: {
  label: string;
  pref: PreferenceKey;
  value: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<string | undefined>(undefined);

  const save = () => {
    clearTimeout(timer.current);
    if (pending.current === undefined) return;
    void runCommand('settings.set', { key: pref, value: pending.current });
    pending.current = undefined;
  };
  const latestSave = useRef(save);
  latestSave.current = save;

  // A change from elsewhere (reset) shows unless an edit is waiting to save.
  useEffect(() => {
    if (pending.current === undefined) setDraft(value);
  }, [value]);

  // Leaving the page saves what was typed.
  useEffect(() => () => latestSave.current(), []);

  return (
    <SettingsTextPresenter
      label={label}
      value={draft}
      placeholder={placeholder}
      onChange={(next) => {
        setDraft(next);
        pending.current = next;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => latestSave.current(), SAVE_AFTER_MS);
      }}
      onBlur={save}
    />
  );
}
