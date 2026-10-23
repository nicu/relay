import type { KeyboardEventHandler } from 'react';
import {
  Chip,
  PaletteDialog,
  PaletteFooter,
  PaletteInput,
} from '../primitives';
import {
  PaletteListPresenter,
  type PaletteListRowView,
  type PaletteListSectionView,
} from './PaletteListPresenter';
import styles from './QuickOpenPresenter.module.css';

export interface QuickOpenRowView extends Omit<
  PaletteListRowView,
  'icon' | 'keys'
> {
  /**
   * Rows that aren't an issue: look up a key in Jira, complete a search
   * operator, all the operators.
   */
  icon?: 'search' | 'filter' | 'info';
  /** When it was last opened ("2h"), or a note. */
  meta?: string;
}

export type QuickOpenSectionView = PaletteListSectionView<QuickOpenRowView>;

export type QuickOpenFilter = 'all' | 'mine' | 'open' | 'pinned';

const FILTERS: { id: QuickOpenFilter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'mine', label: 'Mine' },
  { id: 'open', label: 'Open tabs' },
  { id: 'pinned', label: 'Pinned' },
];

/** ⌘P Go to issue (reference/issue-page 5, 6): recent first, then matches. */
export function QuickOpenPresenter({
  query,
  filter,
  listId,
  sections,
  activeId,
  hints,
  note,
  placeholder,
  onQueryChange,
  onFilterChange,
  onKeyDown,
  onHover,
  onRun,
  onDismiss,
  inline,
}: {
  query: string;
  filter: QuickOpenFilter;
  listId: string;
  sections: QuickOpenSectionView[];
  activeId?: string;
  /** The key bar; none while key hints are hidden (⌘/). */
  hints?: { keys: string[]; label: string }[];
  note?: string;
  placeholder: string;
  onQueryChange: (query: string) => void;
  onFilterChange: (filter: QuickOpenFilter) => void;
  onKeyDown: KeyboardEventHandler<HTMLInputElement>;
  onHover: (id: string) => void;
  onRun: (id: string) => void;
  onDismiss: () => void;
  /** The spotlight's window: the palette is its whole content (`glass` over native glass). */
  inline?: 'glass' | 'solid';
}) {
  return (
    <PaletteDialog label="Go to issue" inline={inline} onDismiss={onDismiss}>
      <PaletteInput
        label="Go to issue"
        placeholder={placeholder}
        value={query}
        listId={listId}
        activeId={activeId}
        onChange={onQueryChange}
        onKeyDown={onKeyDown}
      />
      {query.trim() && (
        // Keep the caret in the field while picking a filter.
        <div className={styles.filters} onMouseDown={(e) => e.preventDefault()}>
          {FILTERS.map((option) => (
            <Chip
              key={option.id}
              selected={filter === option.id}
              onToggle={() => onFilterChange(option.id)}
            >
              {option.label}
            </Chip>
          ))}
        </div>
      )}
      <PaletteListPresenter
        listId={listId}
        sections={sections}
        activeId={activeId}
        empty="No matching issues"
        onHover={onHover}
        onRun={onRun}
      />
      {hints && <PaletteFooter hints={hints} note={note} />}
    </PaletteDialog>
  );
}
