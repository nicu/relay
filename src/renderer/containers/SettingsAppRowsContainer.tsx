import { Fragment } from 'react';
import { runCommand } from '../hooks/useCommands';
import { runRowCommand } from '../hooks/settingsCommands';
import { useStore } from '../hooks/useStore';
import { SettingsAccountPresenter } from '../presenters/SettingsAccountPresenter';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsRowPresenter } from '../presenters/SettingsRowPresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';
import { SettingsThemesPresenter } from '../presenters/SettingsThemesPresenter';
import { PluginRowPresenter } from '../presenters/PluginRowPresenter';
import { PluginSettingsContainer } from './PluginSettingsContainer';
import { SettingsBlock } from '../primitives';
import { pluginRowView } from '../view-models/plugins';
import {
  accountView,
  detailText,
  mcpStatusLine,
  themeChoices,
  updateActions,
  updateStatusLine,
  type SettingsRowOf,
} from '../view-models/settingsPage';
import { SettingsMcpClientsContainer } from './SettingsMcpClientsContainer';
import { SettingsMcpToolsContainer } from './SettingsMcpToolsContainer';
import { SettingsProjectsContainer } from './SettingsProjectsContainer';
import { SettingsReposContainer } from './SettingsReposContainer';

/** The theme cards. */
export function SettingsThemesRowContainer({
  row,
  flash,
}: SettingsRowOf<'themes'>) {
  const theme = useStore('app.theme');
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsThemesPresenter
        themes={themeChoices(theme)}
        onSelect={(id) => void runCommand('app.setTheme', { theme: id })}
      />
    </SettingsBlock>
  );
}

/** The Jira account: who's connected, and connecting. */
export function SettingsAccountRowContainer({
  row,
  flash,
}: SettingsRowOf<'account'>) {
  const connection = useStore('jira.connection');
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsAccountPresenter
        account={accountView(connection)}
        onConnect={() =>
          void runRowCommand(
            connection.status === 'connected'
              ? 'jira.reconnect'
              : 'app.openSetupWindow',
          )
        }
        onDisconnect={() => void runRowCommand('jira.disconnect')}
      />
    </SettingsBlock>
  );
}

/** The MCP server's line. */
export function SettingsMcpStatusRowContainer(
  props: SettingsRowOf<'mcp-status'>,
) {
  const mcpStatus = useStore('mcp.status');
  const line = mcpStatusLine(mcpStatus, props.prefs.mcpMode);
  return (
    <SettingsRowPresenter {...props}>
      <SettingsStatusPresenter tone={line.tone} text={line.text} />
    </SettingsRowPresenter>
  );
}

/** The update's line and what it offers. */
export function SettingsUpdateRowContainer(props: SettingsRowOf<'update'>) {
  const { info, now } = props;
  const update = useStore('app.update');
  const line = updateStatusLine(update, now);
  return (
    <SettingsRowPresenter
      {...props}
      description={detailText('version', info, now)}
    >
      <SettingsStatusPresenter tone={line.tone} text={line.text} />
      <SettingsActionsPresenter
        actions={updateActions(update, {
          check: () => void runCommand('updates.check', undefined),
          download: () => void runCommand('updates.download', undefined),
          install: () => void runCommand('updates.install', undefined),
          openNotes: (url) => void runCommand('app.openExternal', { url }),
        })}
      />
    </SettingsRowPresenter>
  );
}

/** The MCP clients let in. */
export function SettingsMcpClientsRowContainer({
  row,
  now,
  flash,
  onConfirm,
}: SettingsRowOf<'mcp-clients'>) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsMcpClientsContainer now={now} onConfirm={onConfirm} />
    </SettingsBlock>
  );
}

/** The MCP tools offered. */
export function SettingsMcpToolsRowContainer({
  row,
  prefs,
  flash,
}: SettingsRowOf<'mcp-tools'>) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsMcpToolsContainer disabled={prefs.mcpDisabledTools} />
    </SettingsBlock>
  );
}

/** The linked repositories. */
export function SettingsReposRowContainer({
  row,
  prefs,
  flash,
  onConfirm,
}: SettingsRowOf<'repos'>) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsReposContainer
        repositories={prefs.repositories}
        onConfirm={onConfirm}
      />
    </SettingsBlock>
  );
}

/** The followed projects. */
export function SettingsProjectsRowContainer({
  row,
  flash,
}: SettingsRowOf<'projects'>) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsProjectsContainer />
    </SettingsBlock>
  );
}

/** Every plugin, and what it may do. */
export function SettingsPluginsRowContainer({
  row,
  flash,
}: SettingsRowOf<'plugins'>) {
  const plugins = useStore('plugins.list');
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      {plugins.map((plugin) => {
        const view = pluginRowView(plugin);
        return (
          <Fragment key={view.id}>
            <PluginRowPresenter
              {...view}
              onAccessChange={(access) =>
                void runCommand('plugins.setAccess', {
                  plugin: view.id,
                  access,
                })
              }
              onRestart={() =>
                void runCommand('plugins.restart', { plugin: view.id })
              }
            />
            <PluginSettingsContainer plugin={plugin} />
          </Fragment>
        );
      })}
    </SettingsBlock>
  );
}
