import { MCP_CLIENT_KINDS } from '../../shared/mcp';
import type { Preferences } from '../../shared/settings';
import { setPref } from '../hooks/settingsCommands';
import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { useStore } from '../hooks/useStore';
import { AccessLevelPresenter } from '../presenters/AccessLevelPresenter';
import {
  SettingsListPresenter,
  type SettingsListItem,
} from '../presenters/SettingsListPresenter';
import { accessOptions, assistantAccessMeta } from '../view-models/access';
import { mcpClientMeta } from '../view-models/settingsPage';
import type { SettingsConfirm } from './SettingsConfirmContainer';
import { SettingsMcpClientMenuContainer } from './SettingsMcpClientMenuContainer';
import { SettingsMcpClientNameContainer } from './SettingsMcpClientNameContainer';

/**
 * Settings › Access's list (docs/security.md › Access): one level for every
 * AI assistant (`assistantAccess`): Relay's Assistant and each MCP client
 * of the shown account (store `mcp.status`), listed under it with their
 * menus, then Add client. Then the sites they may act on in the browser
 * without asking (`browserSites`, granted once from the review), each with
 * Remove. Plugins have their own levels in Settings › Plugins.
 * Widening any level asks in main's own dialog first (`askFromWindow`).
 */
export function SettingsAccessListContainer({
  prefs,
  now,
  onConfirm,
}: {
  prefs: Preferences;
  now: number;
  onConfirm: (confirm: SettingsConfirm) => void;
}) {
  const { clients } = useStore('mcp.status');
  const add = useMenuButton();

  const assistants: SettingsListItem = {
    id: 'assistants',
    name: 'AI assistants',
    meta: 'Relay’s Assistant and every MCP client below, alike',
    controls: (
      <AccessLevelPresenter
        rowId="assistants"
        label="AI assistants"
        options={accessOptions()}
        value={prefs.assistantAccess}
        onChange={(level) => void setPref('assistantAccess', level)}
      />
    ),
    actions: [],
  };
  const assistant: SettingsListItem = {
    id: 'assistant',
    name: 'Relay’s Assistant',
    meta: assistantAccessMeta(prefs.assistant),
    actions: [],
  };
  const clientItems = clients.map((client): SettingsListItem => ({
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

  const siteItems = prefs.browserSites.map((site): SettingsListItem => ({
    id: `site:${site}`,
    name: site,
    meta: 'AI assistants act in your browser here without asking',
    actions: [
      {
        label: 'Remove',
        onClick: () => void runCommand('browser.forgetSite', { host: site }),
      },
    ],
  }));

  return (
    <>
      <SettingsListPresenter
        empty=""
        items={[assistants, assistant, ...clientItems]}
        add={{
          label: 'Add client',
          open: add.open,
          buttonRef: add.buttonRef,
          onClick: () =>
            void add.show(
              MCP_CLIENT_KINDS.map((entry) => ({
                label: entry.label,
                run: () =>
                  void runCommand('mcp.addClient', { kind: entry.kind }),
              })),
            ),
        }}
      />
      {siteItems.length > 0 && (
        <SettingsListPresenter empty="" items={siteItems} />
      )}
    </>
  );
}
