import type { PluginInfo } from '../../shared/plugins/manifest';
import { runCommand } from '../hooks/useCommands';
import { PluginSettingRowPresenter } from '../presenters/PluginSettingRowPresenter';
import { Switch } from '../primitives';
import {
  pluginRowView,
  pluginSettingViews,
  type PluginSettingView,
} from '../view-models/plugins';
import { SettingsSecretContainer } from './SettingsSecretContainer';
import { SettingsSelectContainer } from './SettingsSelectContainer';
import { SettingsTextContainer } from './SettingsTextContainer';

/**
 * A plugin's settings under its row while it's on (`settings.page`): its
 * fields with the app's own controls (a secret goes to the keychain, never
 * shown again), and Ask before writing while it may write.
 */
export function PluginSettingsContainer({ plugin }: { plugin: PluginInfo }) {
  const id = plugin.manifest.id;
  const { askBeforeWrite } = pluginRowView(plugin);
  return (
    <>
      {askBeforeWrite !== undefined && (
        <PluginSettingRowPresenter
          plugin={id}
          settingKey="askBeforeWrite"
          label="Ask before writing"
          description="Confirm each change it makes to your Jira data."
        >
          <Switch
            testId="plugin-ask-before-write"
            label={`${plugin.manifest.name}: ask before writing`}
            checked={askBeforeWrite}
            onChange={(ask) =>
              void runCommand('plugins.setAskBeforeWrite', {
                plugin: id,
                ask,
              })
            }
          />
        </PluginSettingRowPresenter>
      )}
      {pluginSettingViews(plugin).map((field) => (
        <PluginSettingRowPresenter
          key={field.key}
          plugin={id}
          settingKey={field.key}
          label={field.label}
        >
          <PluginSettingControl plugin={id} field={field} />
        </PluginSettingRowPresenter>
      ))}
    </>
  );
}

/** A setting's control: the app's own for its type. */
function PluginSettingControl({
  plugin,
  field,
}: {
  plugin: string;
  field: PluginSettingView;
}) {
  const set = (value: unknown) =>
    void runCommand('plugins.setSetting', {
      plugin,
      key: field.key,
      value,
    }).catch(() => {});
  switch (field.type) {
    case 'text':
      return (
        <SettingsTextContainer
          label={field.label}
          value={field.value}
          placeholder={field.placeholder}
          onSave={set}
        />
      );
    case 'toggle':
      return (
        <Switch label={field.label} checked={field.value} onChange={set} />
      );
    case 'choice':
      return (
        <SettingsSelectContainer
          label={field.label}
          options={field.options}
          value={field.value}
          onSelect={set}
        />
      );
    case 'secret':
      return (
        <SettingsSecretContainer
          label={field.label}
          stored={field.stored}
          save={(value) =>
            void runCommand('plugins.setSecret', {
              plugin,
              key: field.key,
              value,
            })
          }
        />
      );
  }
}
