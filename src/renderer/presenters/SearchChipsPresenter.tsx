import { HeaderBar, Segmented } from '../primitives';
import { PanelTogglePresenter } from './PanelTogglePresenter';

export interface SearchChipView {
  id: string;
  label: string;
  /** What it found; none for All. */
  count?: number;
}

/**
 * Under the Search page's field: which kind of result shows (All · Issues ·
 * Comments · Code · Docs, with what each found), the one-of-several
 * switch every page uses (`Segmented`), so it never reads as one of the
 * filter pills under it; the preview panel's toggle at the end of the row.
 */
export function SearchChipsPresenter({
  chips,
  chosen,
  onChoose,
  previewOpen,
  previewShortcut,
  onTogglePreview,
}: {
  chips: readonly SearchChipView[];
  chosen: string;
  onChoose: (id: string) => void;
  previewOpen: boolean;
  previewShortcut?: string;
  onTogglePreview: () => void;
}) {
  return (
    <HeaderBar
      testId="search-chips"
      actions={
        <PanelTogglePresenter
          side="right"
          label="Toggle preview panel"
          open={previewOpen}
          shortcut={previewShortcut}
          size="header"
          onToggle={onTogglePreview}
        />
      }
    >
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
