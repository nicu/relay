import type { PluginAccess } from '../../shared/plugins/manifest';
import { Segmented, SettingsRow, type SegmentedOption } from '../primitives';

/**
 * One plugin in Settings › Plugins: its name, what it does and asks for, and
 * Off / Read (/ Read & write, when it asks to write).
 */
export function PluginRowPresenter({
  id,
  name,
  description,
  options,
  access,
  onAccessChange,
}: {
  id: string;
  name: string;
  /** What it does, what it asks for, and its last failure. */
  description: string;
  options: SegmentedOption<PluginAccess>[];
  access: PluginAccess;
  onAccessChange: (access: PluginAccess) => void;
}) {
  return (
    <SettingsRow
      testId={{ id: 'plugin-row', 'data-plugin': id }}
      rowId={`plugins.${id}`}
      label={name}
      description={description}
    >
      <Segmented
        testId="plugin-row-access"
        label={`${name}: access`}
        options={options}
        value={access}
        onChange={onAccessChange}
      />
    </SettingsRow>
  );
}
