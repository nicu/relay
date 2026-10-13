import type { McpClientAccess } from '../../shared/mcp';
import { runCommand } from '../hooks/useCommands';
import { SettingsSelectContainer } from './SettingsSelectContainer';

const ACCESS: { value: McpClientAccess; label: string }[] = [
  { value: 'read', label: 'Read only' },
  { value: 'read-write', label: 'Read & write' },
];

/** What one MCP client may do: a native menu of Read only and Read & write. */
export function SettingsMcpClientAccessContainer({
  id,
  label,
  access,
}: {
  id: string;
  label: string;
  access: McpClientAccess;
}) {
  const current = ACCESS.find((option) => option.value === access) ?? ACCESS[0];
  return (
    <SettingsSelectContainer
      label={`${label} access`}
      options={ACCESS}
      value={current.value}
      onSelect={(value) =>
        void runCommand('mcp.setClientAccess', { id, access: value })
      }
    />
  );
}
