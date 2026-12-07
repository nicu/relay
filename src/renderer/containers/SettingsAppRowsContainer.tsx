import { ON_OFF } from '../view-models/settingsPage';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { runRowCommand, setPref } from '../hooks/settingsCommands';
import { useStore } from '../hooks/useStore';
import { SettingsAccountPresenter } from '../presenters/SettingsAccountPresenter';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsRowPresenter } from '../presenters/SettingsRowPresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';
import { SettingsThemesPresenter } from '../presenters/SettingsThemesPresenter';
import { Segmented, SettingsBlock } from '../primitives';
import {
  accountView,
  detailText,
  mcpStatusLine,
  themeChoices,
  updateActions,
  updateStatusLine,
  type SettingsRowOf,
} from '../view-models/settingsPage';
import { SettingsPluginListContainer } from './SettingsPluginListContainer';
import {
  SettingsAccessListContainer,
  SettingsBrowserSitesContainer,
} from './SettingsAccessListContainer';
import { AccessLevelPresenter } from '../presenters/AccessLevelPresenter';
import { accessOptions } from '../view-models/access';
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

/** The local MCP server: On / Off, and its line (listening, its error). */
export function SettingsMcpServerRowContainer(
  props: SettingsRowOf<'mcp-server'>,
) {
  const mcpStatus = useStore('mcp.status');
  const on = props.prefs.mcpServer;
  const line = mcpStatusLine(mcpStatus, on);
  return (
    <SettingsRowPresenter {...props}>
      <SettingsStatusPresenter tone={line.tone} text={line.text} />
      <Segmented
        testId="mcp-server-switch"
        label={props.row.label}
        options={ON_OFF}
        value={on ? 'on' : 'off'}
        onChange={(value) => void setPref('mcpServer', value === 'on')}
      />
    </SettingsRowPresenter>
  );
}

/** The update's line and what it offers. */
export function SettingsUpdateRowContainer(props: SettingsRowOf<'update'>) {
  const { info, now } = props;
  const update = useStore('app.update');
  const { platform } = usePlatform();
  const line = updateStatusLine(update, now);
  return (
    <SettingsRowPresenter {...props} description={detailText('version', info)}>
      <SettingsStatusPresenter tone={line.tone} text={line.text} />
      <SettingsActionsPresenter
        actions={updateActions(
          update,
          {
            check: () => void runCommand('updates.check', undefined),
            download: () => void runCommand('updates.download', undefined),
            install: () => void runCommand('updates.install', undefined),
            openNotes: (url) => void runCommand('app.openExternal', { url }),
          },
          platform,
        )}
      />
    </SettingsRowPresenter>
  );
}

/** The plugins in the plugins folder, each with its access (Settings › Plugins). */
export function SettingsPluginListRowContainer({
  row,
  flash,
}: SettingsRowOf<'plugin-list'>) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsPluginListContainer />
    </SettingsBlock>
  );
}

/** Every AI app's one level (`assistantAccess`); widening asks in main's dialog first. */
export function SettingsAccessLevelRowContainer(
  props: SettingsRowOf<'access-level'>,
) {
  return (
    <SettingsRowPresenter {...props}>
      <AccessLevelPresenter
        rowId="assistants"
        label={props.row.label}
        options={accessOptions()}
        value={props.prefs.assistantAccess}
        onChange={(level) => void setPref('assistantAccess', level)}
      />
    </SettingsRowPresenter>
  );
}

/** The local MCP server's apps, then Add client. */
export function SettingsAccessListRowContainer({
  row,
  now,
  flash,
  onConfirm,
}: SettingsRowOf<'access-list'>) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsAccessListContainer now={now} onConfirm={onConfirm} />
    </SettingsBlock>
  );
}

/** The sites AI apps act on without asking. */
export function SettingsBrowserSitesRowContainer({
  row,
  prefs,
  flash,
}: SettingsRowOf<'browser-sites'>) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsBrowserSitesContainer sites={prefs.browserSites} />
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
