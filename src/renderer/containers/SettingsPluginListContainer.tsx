import { runCommand } from '../hooks/useCommands';
import { useStore } from '../hooks/useStore';
import { Segmented } from '../primitives';
import {
  SettingsListPresenter,
  type SettingsListItem,
} from '../presenters/SettingsListPresenter';
import { pluginRowView } from '../view-models/plugins';
import { ON_OFF } from '../view-models/settingsPage';

/**
 * Settings › Plugins' list (docs/plugins.md › Installed plugins): each
 * plugin in the plugins folder with what it does and asks for, On or Off
 * (On grants what its manifest asks; docs/security.md › Access), and
 * Restart once it stopped. Relay's own plugins have what their manifest asks, and no row.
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
        <Segmented
          testId={{ id: 'plugin-switch', 'data-plugin': view.id }}
          label={view.name}
          options={ON_OFF}
          value={view.on ? 'on' : 'off'}
          onChange={(value) =>
            void runCommand('plugins.setAccess', {
              plugin: view.id,
              access: value === 'on' ? view.grant : 'off',
            })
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
