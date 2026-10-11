import { HeaderBar, Segmented, type SegmentedOption } from '../primitives';

export type DryRunTab = 'details' | 'json';

const TABS: SegmentedOption<DryRunTab>[] = [
  { value: 'details', label: 'Details' },
  { value: 'json', label: 'JSON' },
];

/** `Details | JSON` atop the dry run's detail panel. */
export function DryRunTabsPresenter({
  tab,
  onChange,
}: {
  tab: DryRunTab;
  onChange: (tab: DryRunTab) => void;
}) {
  return (
    <HeaderBar dense>
      <Segmented
        variant="labels"
        label="Show"
        options={TABS}
        value={tab}
        onChange={onChange}
      />
    </HeaderBar>
  );
}
