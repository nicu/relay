import type { McpClient } from '../../shared/mcp';
import { commandEntry } from '../view-models/commandEntry';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { MenuButton } from '../primitives';
import type { SettingsConfirm } from './SettingsConfirmContainer';

/**
 * An MCP client's ⋯ in Settings › Access: Copy config, Copy token,
 * Regenerate… and Remove… (the last two ask first).
 */
export function SettingsMcpClientMenuContainer({
  client,
  onConfirm,
}: {
  client: McpClient;
  onConfirm: (confirm: SettingsConfirm) => void;
}) {
  const menu = useMenuButton<HTMLSpanElement>();
  return (
    <span ref={menu.buttonRef}>
      <MenuButton
        testId={{ id: 'mcp-client-menu', 'data-client': client.id }}
        label={`${client.label}: more`}
        expanded={menu.open}
        onMenu={() =>
          void menu.show([
            commandEntry(
              'mcp.copyConfig',
              () => void runCommand('mcp.copyConfig', { id: client.id }),
              { label: 'Copy config' },
            ),
            commandEntry(
              'mcp.revealToken',
              () => void runCommand('mcp.revealToken', { id: client.id }),
              { label: 'Copy token' },
            ),
            { separator: true },
            {
              label: 'Regenerate token…',
              run: () =>
                onConfirm({
                  title: `Regenerate the token for “${client.label}”?`,
                  detail:
                    'The current token stops working at once. The new config is copied; paste it into the client.',
                  confirmLabel: 'Regenerate',
                  call: {
                    id: 'mcp.regenerateToken',
                    params: { id: client.id },
                  },
                }),
            },
            {
              label: 'Remove…',
              run: () =>
                onConfirm({
                  title: `Remove “${client.label}”?`,
                  detail: 'Its token stops working at once.',
                  confirmLabel: 'Remove',
                  call: { id: 'mcp.removeClient', params: { id: client.id } },
                }),
            },
          ])
        }
      />
    </span>
  );
}
