import { useEffect, useRef, useState } from 'react';
import { InlineInput } from '../primitives';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';

const SAVE_AFTER_MS = 500;

/**
 * A text setting, saved a moment after typing stops (and on blur). With
 * `confirm` (an address a credential goes to, which asks before it's used)
 * nothing saves on its own: only that button, shown while the text differs,
 * or Enter; Esc puts the saved value back.
 */
export function SettingsTextContainer({
  label,
  value,
  placeholder,
  confirm,
  variant = 'control',
  onSave,
}: {
  label: string;
  value: string;
  placeholder?: string;
  /** The button that saves, instead of saving while typing. */
  confirm?: string;
  /** `number`: narrow, for a short value (a colour's hex). */
  variant?: 'control' | 'number';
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
  // A field that asks first saves nothing as the page closes.
  const leave = () => void (confirm || save());
  const latestLeave = useRef(leave);
  latestLeave.current = leave;

  // A change from elsewhere (reset) shows unless an edit is waiting to save.
  useEffect(() => {
    if (pending.current === undefined) setDraft(value);
  }, [value]);

  // Leaving the page saves what was typed.
  useEffect(() => () => latestLeave.current(), []);

  if (confirm) {
    const use = () => {
      if (draft.trim() !== value) onSave(draft.trim());
    };
    return (
      <>
        <InlineInput
          variant="control"
          label={label}
          value={draft}
          placeholder={placeholder}
          onChange={setDraft}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              use();
            } else if (event.key === 'Escape' && draft !== value) {
              event.preventDefault();
              event.stopPropagation();
              setDraft(value);
            }
          }}
        />
        {draft.trim() !== value && (
          <SettingsActionsPresenter
            actions={[{ label: confirm, onClick: use }]}
          />
        )}
      </>
    );
  }

  return (
    <InlineInput
      variant={variant}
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
