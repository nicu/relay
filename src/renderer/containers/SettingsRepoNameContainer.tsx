import { runCommand } from '../hooks/useCommands';
import { useDraftField } from '../hooks/useDraftField';
import { InlineInput } from '../primitives';

/**
 * A repository's name, renamed in place: saved on blur or Enter, Esc
 * reverts. It prefixes the repository's paths for the Assistant, so a name
 * another repository has (any case) reverts too.
 */
export function SettingsRepoNameContainer({
  id,
  name,
  taken,
}: {
  id: string;
  name: string;
  /** The other repositories' names. */
  taken: string[];
}) {
  const field = useDraftField(
    name,
    (draft) => {
      const next = draft.trim().replace(/[\\/]+/g, '-');
      if (!next) return name;
      if (taken.some((other) => other.toLowerCase() === next.toLowerCase()))
        return name;
      if (next !== name)
        void runCommand('assistant.updateRepository', {
          id,
          change: { name: next },
        });
      return next;
    },
    { blurOnEnter: true },
  );

  return (
    <InlineInput
      variant="name"
      label="Repository name"
      value={field.draft}
      onChange={field.setDraft}
      onBlur={field.onBlur}
      onKeyDown={field.onKeyDown}
    />
  );
}
