import { Chip, HeaderBar, Text } from '../primitives';
import { PanelTogglePresenter } from './PanelTogglePresenter';
import styles from './SearchChipsPresenter.module.css';

export interface SearchChipView {
  id: string;
  label: string;
  /** What it found; none for All. */
  count?: number;
}

/**
 * Under the Search page's field: a chip per kind (All · Issues · Comments
 * · Code · Docs) with what each found, and the preview panel's toggle at
 * the end of the row.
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
      toolbar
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
      <span className={styles.chips} role="group" aria-label="Show">
        {chips.map((chip) => (
          <Chip
            key={chip.id}
            testId={{ id: 'search-chip', 'data-chip': chip.id }}
            selected={chip.id === chosen}
            onToggle={() => onChoose(chip.id)}
          >
            {chip.label}
            {chip.count !== undefined && (
              <Text testId="search-chip-count" variant="count">
                {chip.count}
              </Text>
            )}
          </Chip>
        ))}
      </span>
    </HeaderBar>
  );
}
