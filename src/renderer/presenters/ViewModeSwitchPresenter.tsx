import { Segmented, type SegmentedOption } from '../primitives';
import type { IssuesViewMode } from '../view-models/epicPage';

/**
 * The list / board switch at the end of a view's header (My work, an
 * epic's page, which adds its timeline): the one way issue views change
 * layout. `options`: the layouts the view offers (`viewModeOptions`).
 */
export function ViewModeSwitchPresenter({
  mode,
  options,
  onChange,
}: {
  mode: IssuesViewMode;
  options: SegmentedOption<IssuesViewMode>[];
  onChange: (mode: IssuesViewMode) => void;
}) {
  return (
    <Segmented
      testId="view-mode-switch"
      options={options}
      value={mode}
      label="Layout"
      onChange={onChange}
    />
  );
}
