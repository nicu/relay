import type { AccessLevel } from '../../shared/access';
import { Segmented, type SegmentedOption } from '../primitives';

/**
 * One row's level in Settings › Access: Off / Read / Read & write, the same
 * control for the Assistant, an MCP client and a plugin.
 */
export function AccessLevelPresenter({
  rowId,
  label,
  options,
  value,
  onChange,
}: {
  /** `assistant`, `client:<id>` or `plugin:<id>`. */
  rowId: string;
  /** Whose level it is, for the control's name ("Claude Code"). */
  label: string;
  options: SegmentedOption<AccessLevel>[];
  value: AccessLevel;
  onChange: (level: AccessLevel) => void;
}) {
  return (
    <Segmented
      testId={{ id: 'access-level', 'data-access-row': rowId }}
      label={`${label}: access`}
      options={options}
      value={value}
      onChange={onChange}
    />
  );
}
