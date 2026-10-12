import { MCP_CLIENT_KINDS, type McpClient } from '../../shared/mcp';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { useStore } from '../hooks/useStore';
import { SettingsMcpClientsPresenter } from '../presenters/SettingsMcpClientsPresenter';
import { SettingsMcpClientAccessContainer } from './SettingsMcpClientAccessContainer';
import { SettingsMcpClientNameContainer } from './SettingsMcpClientNameContainer';
import type { SettingsConfirm } from './SettingsRowContainer';

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** "just now", "3 minutes ago", "yesterday". */
function ago(at: number, now: number) {
  const seconds = Math.round((at - now) / 1000);
  if (Math.abs(seconds) < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (Math.abs(minutes) < 60) return relative.format(minutes, 'minute');
  const hours = Math.round(minutes / 60);
  if (Math.abs(hours) < 24) return relative.format(hours, 'hour');
  return relative.format(Math.round(hours / 24), 'day');
}

/** "Claude Code 1.0.4 · last used 2 minutes ago", or "Never used". */
function meta(client: McpClient, now: number) {
  const reported = [client.reportedName, client.reportedVersion]
    .filter(Boolean)
    .join(' ');
  const used =
    client.lastUsedAt === null
      ? 'never used'
      : `last used ${ago(client.lastUsedAt, now)}`;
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
