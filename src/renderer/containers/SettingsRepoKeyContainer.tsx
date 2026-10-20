import { useState } from 'react';
import { isProjectKey } from '../../shared/settings';
import { useDraftField } from '../hooks/useDraftField';
import { InlineInput } from '../primitives';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';

/**
 * A project key typed in, for a project no stored issue belongs to: Enter
 * or the pick button (Choose folder…, Add project) takes it, Esc or Cancel
 * leaves. A key that isn't one says so until it's changed.
 */
export function SettingsRepoKeyContainer({
  pickLabel = 'Choose folder…',
  onPick,
  onDone,
}: {
  pickLabel?: string;
  onPick: (project: string) => void;
  onDone: () => void;
}) {
  const [invalid, setInvalid] = useState<string | null>(null);
  const field = useDraftField('', (draft) => {
    const key = draft.trim().toUpperCase();
    if (isProjectKey(key)) {
      onDone();
      onPick(key);
    } else if (key) setInvalid(draft.trim());
    return draft;
  });
  return (
    <>
      <InlineInput
        variant="control"
        label="Project key"
        placeholder="Project key, e.g. PAY"
        value={field.draft}
        autoFocus
        onChange={(next) => {
          setInvalid(null);
          field.setDraft(next);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.preventDefault();
            event.stopPropagation();
            onDone();
          } else field.onKeyDown(event);
        }}
      />
      {invalid !== null && (
        <SettingsStatusPresenter
          tone="bad"
          text={`“${invalid}” isn’t a project key: a letter, then letters, digits or _ (PAY, ONE2)`}
        />
      )}
      <SettingsActionsPresenter
        actions={[
          { label: pickLabel, onClick: field.onBlur },
          { label: 'Cancel', onClick: onDone },
        ]}
      />
    </>
  );
}
