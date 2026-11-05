import type { PluginAccess } from '../../shared/plugins/manifest';
import {
  Button,
  Segmented,
  SettingsRow,
  type SegmentedOption,
} from '../primitives';

/**
 * One plugin in Settings › Plugins: its name, what it does and asks for, and
 * Off / Read (/ Read & write, when it asks to write); Restart once its
 * process crashed or hung.
 */
export function PluginRowPresenter({
  id,
  name,
  description,
  options,
  access,
  stopped,
  onAccessChange,
  onRestart,
}: {
  id: string;
  name: string;
  /** What it does, what it asks for, and its last failure. */
  description: string;
  options: SegmentedOption<PluginAccess>[];
  access: PluginAccess;
  /** Its process crashed or hung: offer Restart. */
  stopped: boolean;
  onAccessChange: (access: PluginAccess) => void;
  onRestart: () => void;
}) {
  return (
    <SettingsRow
      testId={{ id: 'plugin-row', 'data-plugin': id }}
      rowId={`plugins.${id}`}
      label={name}
      description={description}
    >
      {stopped && (
        <Button
          testId="plugin-row-restart"
          size="control"
          variant="raised"
          onClick={onRestart}
        >
          Restart
        </Button>
      )}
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
