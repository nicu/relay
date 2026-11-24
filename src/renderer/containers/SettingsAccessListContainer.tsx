import type { AccessLevel } from '../../shared/access';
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
import { pluginRowView } from '../view-models/plugins';
import { mcpClientMeta } from '../view-models/settingsPage';
import type { SettingsConfirm } from './SettingsConfirmContainer';
import { SettingsMcpClientMenuContainer } from './SettingsMcpClientMenuContainer';
import { SettingsMcpClientNameContainer } from './SettingsMcpClientNameContainer';

/**
 * Settings › Access's one list of everything that can act on the data:
 * Relay's Assistant, each MCP client of the shown account (store
 * `mcp.status`) and each plugin (store `plugins.list`), each with the same
 * Off / Read / Read & write; then Add client. Widening any of them asks in
 * main's own dialog first (`askFromWindow`).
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
  const plugins = useStore('plugins.list') ?? [];
  const add = useMenuButton();

  const assistant: SettingsListItem = {
    id: 'assistant',
    name: 'Relay’s Assistant',
    meta: assistantAccessMeta(prefs.assistant),
    controls: (
      <AccessLevelPresenter
        rowId="assistant"
        label="Relay’s Assistant"
        options={accessOptions()}
        value={prefs.assistantAccess}
        onChange={(level) => void setPref('assistantAccess', level)}
      />
    ),
    actions: [],
  };

  const clientItems = clients.map((client): SettingsListItem => ({
    id: `client:${client.id}`,
    name: (
      <SettingsMcpClientNameContainer id={client.id} label={client.label} />
    ),
    meta: mcpClientMeta(client, now),
    controls: (
      <>
        <AccessLevelPresenter
          rowId={`client:${client.id}`}
          label={client.label}
          options={accessOptions()}
          value={client.access}
          onChange={(access: AccessLevel) =>
            void runCommand('mcp.setClientAccess', { id: client.id, access })
          }
        />
        <SettingsMcpClientMenuContainer client={client} onConfirm={onConfirm} />
      </>
    ),
    actions: [],
  }));

  const pluginItems = plugins.map((plugin): SettingsListItem => {
    const view = pluginRowView(plugin);
    return {
      id: `plugin:${view.id}`,
      name: view.name,
      meta: view.description,
      controls: (
        <AccessLevelPresenter
          rowId={`plugin:${view.id}`}
          label={view.name}
          options={view.options}
          value={view.access}
          onChange={(access) =>
            void runCommand('plugins.setAccess', { plugin: view.id, access })
          }
        />
      ),
      actions: view.stopped
        ? [
            {
              label: 'Restart',
              onClick: () =>
                void runCommand('plugins.restart', { plugin: view.id }),
            },
          ]
        : [],
    };
  });

  return (
    <SettingsListPresenter
      empty=""
      items={[assistant, ...clientItems, ...pluginItems]}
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
