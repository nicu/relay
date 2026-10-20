import { runCommand } from '../hooks/useCommands';
import { useDraftField } from '../hooks/useDraftField';
import { InlineInput } from '../primitives';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';

/**
 * The model's API key, write-only: what's typed goes to the keychain on
 * Enter or blur and the field empties; a stored key is never shown.
 */
export function SettingsSecretContainer({
  label,
  hasKey,
  onSaved,
}: {
  label: string;
  /** Whether one is stored; unknown until the endpoint is tested. */
  hasKey: boolean | undefined;
  onSaved: () => void;
}) {
  const field = useDraftField('', (draft) => {
    const key = draft.trim();
    if (key) {
      void runCommand('assistant.setApiKey', { key }).then(onSaved);
    }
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
          hasKey ? 'Stored in the keychain' : hasKey === false ? 'None' : ''
        }
        onChange={field.setDraft}
        onBlur={field.onBlur}
        onKeyDown={field.onKeyDown}
      />
      {hasKey && (
        <SettingsActionsPresenter
          actions={[
            {
              label: 'Remove',
              danger: true,
              onClick: () =>
                void runCommand('assistant.setApiKey', { key: null }).then(
                  onSaved,
                ),
            },
          ]}
        />
      )}
    </>
  );
}
