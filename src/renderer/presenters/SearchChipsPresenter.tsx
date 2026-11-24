import { HeaderBar, Segmented } from '../primitives';
import type { SearchChipView } from '../view-models/searchChips';

/**
 * Under the Search page's field: which kind of result shows (All · Issues ·
 * Comments · Code · Docs, with what each found), the one-of-several
 * switch every page uses (`Segmented`), so it never reads as one of the
 * filter pills under it. The preview panel's toggle is the header's.
 */
export function SearchChipsPresenter({
  chips,
  chosen,
  onChoose,
}: {
  chips: readonly SearchChipView[];
  chosen: string;
  onChoose: (id: string) => void;
}) {
  return (
    <HeaderBar testId="search-chips">
      <Segmented
        testId="search-kinds"
        label="Show"
        options={chips.map((chip) => ({
          value: chip.id,
          label: chip.label,
          count: chip.count,
        }))}
        value={chosen}
        onChange={onChoose}
      />
    </HeaderBar>
  );
}
