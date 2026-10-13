import { runCommand } from '../hooks/useCommands';
import { useDraftField } from '../hooks/useDraftField';
import { InlineInput } from '../primitives';

/** A client's label, renamed in place: saved on blur or Enter, Esc reverts. */
export function SettingsMcpClientNameContainer({
  id,
  label,
}: {
  id: string;
  label: string;
}) {
  const field = useDraftField(
    label,
    (draft) => {
      const next = draft.trim();
      if (!next) return label;
      if (next !== label)
        void runCommand('mcp.renameClient', { id, label: next });
      return draft;
    },
    { blurOnEnter: true },
  );

  return (
    <InlineInput
      variant="name"
      label="Client name"
      value={field.draft}
      onChange={field.setDraft}
      onBlur={field.onBlur}
      onKeyDown={field.onKeyDown}
    />
  );
}
