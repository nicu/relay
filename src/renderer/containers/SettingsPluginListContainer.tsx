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
 * Settings › Plugins' list (docs/plugins.md › Installed plugins): those
 * Relay ships, then each in the plugins folder, with what it does and asks
 * for, On or Off (On grants what its manifest asks; docs/security.md ›
 * Access), Settings… when it has settings (its dialog), and Restart once
 * it stopped. Every one is off until turned on.
 * Widening a level asks in main's own dialog first (`askFromWindow`).
 */
export function SettingsPluginListContainer() {
  const plugins = useStore('plugins.list') ?? [];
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
      actions: [
        ...(plugin.manifest.settings.length
          ? [
              {
                label: 'Settings…',
                onClick: () =>
                  void runCommand('plugins.settings', { plugin: view.id }),
              },
            ]
          : []),
        ...(view.stopped
          ? [
              {
                label: 'Restart',
                onClick: () =>
                  void runCommand('plugins.restart', { plugin: view.id }),
              },
            ]
          : []),
      ],
    };
  });
  return <SettingsListPresenter empty="No plugins yet." items={items} />;
}
