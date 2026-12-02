import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { AccessLevelPresenter } from '../presenters/AccessLevelPresenter';
import {
  SettingsListPresenter,
  type SettingsListItem,
} from '../presenters/SettingsListPresenter';
import { pluginRowView } from '../view-models/plugins';

/**
 * Settings › Plugins' list (docs/plugins.md › Installed plugins): each
 * plugin in the plugins folder with what it does and asks for, its own
 * Off / Read / Read & write (docs/security.md › Access), and Restart once it
 * stopped. Relay's own plugins have what their manifest asks, and no row.
 * Widening a level asks in main's own dialog first (`askFromWindow`).
 */
export function SettingsPluginListContainer() {
  const plugins = (useStore('plugins.list') ?? []).filter(
    (plugin) => !plugin.builtIn,
  );
  const items = plugins.map((plugin): SettingsListItem => {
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
      empty="No plugins in the plugins folder yet."
      items={items}
    />
  );
}
