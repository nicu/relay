import { useDraftField } from '../hooks/useDraftField';
import { InlineInput } from '../primitives';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';

/**
 * A secret, write-only (the model's API key, the calendar feed's URL):
 * what's typed goes to the keychain through `save` on Enter or blur and the
 * field empties; a stored one is never shown, only Remove (`save(null)`).
 */
export function SettingsSecretContainer({
  label,
  stored,
  save,
}: {
  label: string;
  /** Whether one is stored; undefined while unknown. */
  stored: boolean | undefined;
  save: (value: string | null) => void;
}) {
  const field = useDraftField('', (draft) => {
    const value = draft.trim();
    if (value) save(value);
    return '';
  });

  return (
    <>
      <InlineInput
        variant="control"
        type="password"
        label={label}
        value={field.draft}
        placeholder={
          stored ? 'Stored in the keychain' : stored === false ? 'None' : ''
        }
        onChange={field.setDraft}
        onBlur={field.onBlur}
        onKeyDown={field.onKeyDown}
      />
      {stored && (
        <SettingsActionsPresenter
          actions={[
            { label: 'Remove', danger: true, onClick: () => save(null) },
          ]}
        />
      )}
    </>
  );
}
