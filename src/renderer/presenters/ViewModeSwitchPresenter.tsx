import { Segmented, type SegmentedOption } from '../primitives';

export type IssuesViewMode = 'list' | 'board';

const MODES: SegmentedOption<IssuesViewMode>[] = [
  { value: 'list', icon: 'list', label: 'List' },
  { value: 'board', icon: 'board', label: 'Board' },
];

/**
 * The list / board switch at the end of a view's header (My work, an
 * epic's page): the one way issue views change layout.
 */
export function ViewModeSwitchPresenter({
  mode,
  onChange,
}: {
  mode: IssuesViewMode;
  onChange: (mode: IssuesViewMode) => void;
}) {
  return (
    <Segmented
      options={MODES}
      value={mode}
      label="Layout"
      onChange={onChange}
    />
  );
}
