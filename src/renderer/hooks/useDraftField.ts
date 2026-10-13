import { useEffect, useState, type KeyboardEvent } from 'react';

/**
 * A text field edited as a draft of a saved value: saved on blur or Enter,
 * Esc reverts (and stops there, so a modal stays open). A change to the
 * saved value from elsewhere (reset, rename) shows.
 *
 * `save` gets the draft, runs whatever saves it and returns what the field
 * shows next: the saved value to revert, or the draft as cleaned up.
 * With `blurOnEnter`, Enter leaves the field and the blur saves.
 */
export function useDraftField(
  saved: string,
  save: (draft: string) => string,
  { blurOnEnter = false }: { blurOnEnter?: boolean } = {},
) {
  const [draft, setDraft] = useState(saved);

  useEffect(() => setDraft(saved), [saved]);

  const onBlur = () => setDraft(save(draft));

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      if (blurOnEnter) event.currentTarget.blur();
      else onBlur();
    } else if (event.key === 'Escape' && draft !== saved) {
      event.preventDefault();
      event.stopPropagation();
      setDraft(saved);
    }
  };

  return { draft, setDraft, onBlur, onKeyDown };
}
