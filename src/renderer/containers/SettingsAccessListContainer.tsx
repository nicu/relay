import { MCP_CLIENT_KINDS } from '../../shared/mcp';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { useStore } from '../hooks/useStore';
import {
  SettingsListPresenter,
  type SettingsListItem,
} from '../presenters/SettingsListPresenter';
import { mcpClientMeta } from '../view-models/settingsPage';
import type { SettingsConfirm } from './SettingsConfirmContainer';
import { SettingsMcpClientMenuContainer } from './SettingsMcpClientMenuContainer';
import { SettingsMcpClientNameContainer } from './SettingsMcpClientNameContainer';

/**
 * Settings › Access › Local MCP server's apps (docs/security.md › Access):
 * each MCP client of the shown account (store `mcp.status`) with its menu,
 * then Add client. Their level is the one above (`assistantAccess`).
 */
export function SettingsAccessListContainer({
  now,
  onConfirm,
}: {
  now: number;
  onConfirm: (confirm: SettingsConfirm) => void;
}) {
  const { clients } = useStore('mcp.status');
  const add = useMenuButton();

  const items = clients.map((client): SettingsListItem => ({
    id: `client:${client.id}`,
    name: (
      <SettingsMcpClientNameContainer id={client.id} label={client.label} />
    ),
    meta: mcpClientMeta(client, now),
    controls: (
      <SettingsMcpClientMenuContainer client={client} onConfirm={onConfirm} />
    ),
    actions: [],
  }));

  return (
    <SettingsListPresenter
      empty="No apps yet"
      items={items}
      add={{
        label: 'Add client',
        open: add.open,
        buttonRef: add.buttonRef,
        onClick: () =>
          void add.show(
            MCP_CLIENT_KINDS.map((entry) => ({
              label: entry.label,
              run: () => void runCommand('mcp.addClient', { kind: entry.kind }),
            })),
          ),
      }}
    />
  );
}

/** The sites AI apps act on in the browser without asking (`browserSites`), each with Remove. */
export function SettingsBrowserSitesContainer({
  sites,
}: {
  sites: readonly string[];
}) {
  return (
    <SettingsListPresenter
      empty=""
      items={sites.map((site): SettingsListItem => ({
        id: `site:${site}`,
        name: site,
        meta: 'Acted on without asking',
        actions: [
          {
            label: 'Remove',
            onClick: () =>
              void runCommand('browser.forgetSite', { host: site }),
          },
        ],
      }))}
    />
  );
}
