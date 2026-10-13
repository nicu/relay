import { formatAgo } from '../../shared/format';
import { MCP_CLIENT_KINDS, type McpClient } from '../../shared/mcp';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { useStore } from '../hooks/useStore';
import { SettingsMcpClientsPresenter } from '../presenters/SettingsMcpClientsPresenter';
import { SettingsMcpClientAccessContainer } from './SettingsMcpClientAccessContainer';
import { SettingsMcpClientNameContainer } from './SettingsMcpClientNameContainer';
import type { SettingsConfirm } from './SettingsConfirmContainer';

/** "Claude Code 1.0.4 · last used 2 minutes ago", or "Never used". */
function meta(client: McpClient, now: number) {
  const reported = [client.reportedName, client.reportedVersion]
    .filter(Boolean)
    .join(' ');
  const used =
    client.lastUsedAt === null
      ? 'never used'
      : `last used ${formatAgo(client.lastUsedAt, now)}`;
  const line = reported ? `${reported} · ${used}` : used;
  return line.charAt(0).toUpperCase() + line.slice(1);
}

/** The MCP clients (store `mcp.status`): copy, regenerate, remove, add. */
export function SettingsMcpClientsContainer({
  now,
  onConfirm,
}: {
  now: number;
  onConfirm: (confirm: SettingsConfirm) => void;
}) {
  const { clients } = useStore('mcp.status');
  const menu = useMenuButton();

  return (
    <SettingsMcpClientsPresenter
      empty="No clients yet. Add one, then paste its config into the client."
      clients={clients.map((client) => ({
        id: client.id,
        name: (
          <SettingsMcpClientNameContainer id={client.id} label={client.label} />
        ),
        meta: meta(client, now),
        access: (
          <SettingsMcpClientAccessContainer
            id={client.id}
            label={client.label}
            access={client.access}
          />
        ),
        onCopy: () => void runCommand('mcp.copyConfig', { id: client.id }),
        onRegenerate: () =>
          onConfirm({
            title: `Regenerate the token for “${client.label}”?`,
            detail:
              'The current token stops working at once. The new config is copied; paste it into the client.',
            confirmLabel: 'Regenerate',
            command: 'mcp.regenerateToken',
            params: { id: client.id },
          }),
        onRemove: () =>
          onConfirm({
            title: `Remove “${client.label}”?`,
            detail: 'Its token stops working at once.',
            confirmLabel: 'Remove',
            command: 'mcp.removeClient',
            params: { id: client.id },
          }),
      }))}
      addOpen={menu.open}
      addRef={menu.buttonRef}
      onAdd={() =>
        void menu.show(
          MCP_CLIENT_KINDS.map((entry) => ({
            label: entry.label,
            run: () => void runCommand('mcp.addClient', { kind: entry.kind }),
          })),
        )
      }
    />
  );
}
