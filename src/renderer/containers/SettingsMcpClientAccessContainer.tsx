import type { McpClientAccess } from '../../shared/mcp';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { SettingsSelectPresenter } from '../presenters/SettingsSelectPresenter';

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
  const menu = useMenuButton();
  const current = ACCESS.find((option) => option.value === access) ?? ACCESS[0];
  return (
    <SettingsSelectPresenter
      label={`${label} access`}
      value={current.label}
      open={menu.open}
      buttonRef={menu.buttonRef}
      onOpen={() =>
        void menu.show(
          ACCESS.map((option) => ({
            label: option.label,
            checked: option === current,
            run: () =>
              void runCommand('mcp.setClientAccess', {
                id,
                access: option.value,
              }),
          })),
        )
      }
    />
  );
}
