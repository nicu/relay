import type { ReactNode } from 'react';
import { SettingsRow } from '../primitives';

/**
 * One of a plugin's settings in Settings › Plugins, under its row: the
 * field's label, its control at the end (`settings.page`).
 */
export function PluginSettingRowPresenter({
  plugin,
  settingKey,
  label,
  description,
  children,
}: {
  plugin: string;
  settingKey: string;
  label: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <SettingsRow
      testId={{
        id: 'plugin-setting',
        'data-plugin': plugin,
        'data-key': settingKey,
      }}
      rowId={`plugins.${plugin}.${settingKey}`}
      label={label}
      description={description}
    >
      {children}
    </SettingsRow>
  );
}
