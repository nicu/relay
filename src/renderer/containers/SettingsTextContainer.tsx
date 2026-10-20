import { useEffect, useRef, useState } from 'react';
import { InlineInput } from '../primitives';

const SAVE_AFTER_MS = 500;

/** A text setting, saved a moment after typing stops (and on blur). */
export function SettingsTextContainer({
  label,
  value,
  placeholder,
  onSave,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onSave: (value: string) => void;
}) {
  const [draft, setDraft] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const pending = useRef<string | undefined>(undefined);

  const save = () => {
    clearTimeout(timer.current);
    if (pending.current === undefined) return;
    onSave(pending.current);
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
    <InlineInput
      variant="control"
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
