import { useEffect, useState } from 'react';
import { runCommand } from '../hooks/useCommands';
import { SettingsNameInput } from '../primitives';

/** A client's label, renamed in place: saved on blur or Enter, Esc reverts. */
export function SettingsMcpClientNameContainer({
  id,
  label,
}: {
  id: string;
  label: string;
}) {
  const [draft, setDraft] = useState(label);
  useEffect(() => setDraft(label), [label]);

  const save = () => {
    const next = draft.trim();
    if (!next) {
      setDraft(label);
      return;
    }
    if (next !== label)
      void runCommand('mcp.renameClient', { id, label: next });
  };

  return (
    <SettingsNameInput
      label="Client name"
      value={draft}
      onChange={setDraft}
      onBlur={save}
      onKeyDown={(event) => {
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === 'Escape' && draft !== label) {
          event.preventDefault();
          event.stopPropagation();
          setDraft(label);
        }
      }}
    />
  );
}
