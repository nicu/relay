import { runCommand } from '../hooks/useCommands';
import { useMenuButton } from '../hooks/useContextMenu';
import { usePersistentState } from '../hooks/usePersistentState';
import { usePlatform } from '../hooks/usePlatform';
import { runRowCommand, setPref } from '../hooks/settingsCommands';
import { useStore } from '../hooks/useStore';
import { SettingsAccountPresenter } from '../presenters/SettingsAccountPresenter';
import { SettingsActionsPresenter } from '../presenters/SettingsActionsPresenter';
import { SettingsRowPresenter } from '../presenters/SettingsRowPresenter';
import { SettingsStatusPresenter } from '../presenters/SettingsStatusPresenter';
import { SettingsThemesPresenter } from '../presenters/SettingsThemesPresenter';
import { MenuButton, Segmented, SettingsBlock, Switch } from '../primitives';
import {
  accountView,
  attachmentCacheText,
  CACHE_CLEARS,
  CACHE_LIMITS,
  describedWith,
  detailText,
  mcpStatusLine,
  themeChoices,
  toolsOnText,
  updateActions,
  updateStatusLine,
  type SettingsRowOf,
} from '../view-models/settingsPage';
import { SettingsPluginListContainer } from './SettingsPluginListContainer';
import { SettingsAccessListContainer } from './SettingsAccessListContainer';
import { SettingsMcpToolsContainer } from './SettingsMcpToolsContainer';
import { SettingsReposContainer } from './SettingsReposContainer';
import { SettingsSelectContainer } from './SettingsSelectContainer';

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

const ON_OFF = [
  { value: 'off', label: 'Off' },
  { value: 'on', label: 'On' },
];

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

/** Everything that can act on the data: the Assistant, clients, browser sites. */
export function SettingsAccessListRowContainer({
  row,
  prefs,
  now,
  flash,
  onConfirm,
}: SettingsRowOf<'access-list'>) {
  return (
    <SettingsBlock rowId={row.id} flash={flash}>
      <SettingsAccessListContainer
        prefs={prefs}
        now={now}
        onConfirm={onConfirm}
      />
    </SettingsBlock>
  );
}

/**
 * The tools offered, folded under "Choose tools…" (how many are on beside
 * it); unfolded, the outline of every tool.
 */
export function SettingsMcpToolsRowContainer(
  props: SettingsRowOf<'mcp-tools'>,
) {
  const { row, prefs, flash, searching } = props;
  const { tools } = useStore('mcp.status');
  const [open, setOpen] = usePersistentState(
    'relay.settings.tools.open',
    false,
  );
  const shown = open && !searching;
  return (
    <>
      <SettingsRowPresenter
        {...props}
        description={describedWith(
          row.description,
          toolsOnText(tools.length, prefs.disabledTools),
        )}
      >
        <SettingsActionsPresenter
          actions={[
            {
              label: shown ? 'Hide tools' : 'Choose tools…',
              onClick: () => setOpen(!shown),
            },
          ]}
        />
      </SettingsRowPresenter>
      {shown && (
        <SettingsBlock rowId={`${row.id}.list`} flash={flash}>
          <SettingsMcpToolsContainer disabled={prefs.disabledTools} />
        </SettingsBlock>
      )}
    </>
  );
}

/** The attachment cache: on or off, its limit, its size, clearing it. */
export function SettingsAttachmentCacheRowContainer(
  props: SettingsRowOf<'attachment-cache'>,
) {
  const { prefs, info } = props;
  const on = prefs.cacheAttachments;
  const cacheMenu = useMenuButton<HTMLSpanElement>();
  return (
    <SettingsRowPresenter
      {...props}
      description={describedWith(
        props.row.description,
        attachmentCacheText(info),
      )}
    >
      {on && (
        <SettingsSelectContainer
          label="Attachment cache limit"
          options={CACHE_LIMITS}
          value={prefs.attachmentsMaxMB}
          onSelect={(value) => void setPref('attachmentsMaxMB', value)}
        />
      )}
      <span ref={cacheMenu.buttonRef}>
        <MenuButton
          testId="attachment-cache-clear"
          icon="trash"
          label="Clear cached attachments"
          size="md"
          expanded={cacheMenu.open}
          onMenu={() => void openCacheMenu()}
        />
      </span>
      <Switch
        testId="attachment-cache-switch"
        label="Cache attachments"
        checked={on}
        onChange={(checked) => void setPref('cacheAttachments', checked)}
      />
    </SettingsRowPresenter>
  );

  function openCacheMenu() {
    return cacheMenu.show(
      CACHE_CLEARS.map((clear) => ({
        label: clear.label,
        run: () => void runRowCommand(clear.command),
      })),
    );
  }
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
