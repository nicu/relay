import type { KeyboardEventHandler } from 'react';
import {
  Icon,
  PaletteChip,
  PaletteDialog,
  PaletteFooter,
  PaletteInput,
} from '../primitives';
import type { SearchPillView } from '../view-models/quickOpenPills';
import { PaletteListPresenter } from './PaletteListPresenter';
import styles from './QuickOpenPresenter.module.css';
import { SearchPillsPresenter } from './SearchPillsPresenter';
import type { QuickOpenSectionView } from '../view-models/quickOpen';

/**
 * ⌘P Go to issue (reference/issue-page 5, 6), the finder on issues: its
 * `Issues` chip says so (⌫ in the empty field drops it, back to ⌘K, as
 * ⌘K's selection chip goes); recent first, then matches.
 */
export function QuickOpenPresenter({
  query,
  pills,
  pillCursor,
  pillDomId,
  listId,
  sections,
  activeId,
  note,
  placeholder,
  onQueryChange,
  onPill,
  onKeyDown,
  onHover,
  onRun,
  onDismiss,
}: {
  query: string;
  /** The pills under the field, in groups (where, who, which). */
  pills: SearchPillView[][];
  /** The pill Tab is on. */
  pillCursor?: string;
  /** A pill's element id, which its menu drops from. */
  pillDomId: (id: string) => string;
  listId: string;
  sections: QuickOpenSectionView[];
  activeId?: string;
  note?: string;
  placeholder: string;
  onQueryChange: (query: string) => void;
  onPill: (id: string) => void;
  onKeyDown: KeyboardEventHandler<HTMLInputElement>;
  onHover: (id: string) => void;
  onRun: (id: string) => void;
  onDismiss: () => void;
}) {
  return (
    <PaletteDialog
      testId="quick-open"
      label="Go to issue"
      onDismiss={onDismiss}
    >
      <div className={styles.context}>
        <PaletteChip
          testId="quick-open-chip"
          lead={<Icon name="search" size="sm" />}
        >
          Issues
        </PaletteChip>
      </div>
      <PaletteInput
        testId="quick-open-input"
        label="Go to issue"
        placeholder={placeholder}
        value={query}
        listId={listId}
        activeId={activeId}
        onChange={onQueryChange}
        onKeyDown={onKeyDown}
      />
      {/* The caret stays in the field while picking a pill. */}
      <div className={styles.filters}>
        <SearchPillsPresenter
          pills={pills}
          cursor={pillCursor}
          domId={pillDomId}
          keepFocus
          onPill={onPill}
        />
      </div>
      <PaletteListPresenter
        listId={listId}
        sections={sections}
        activeId={activeId}
        empty={`No issues match “${query.trim()}”`}
        flushTop
        onHover={onHover}
        onRun={onRun}
      />
      {note && <PaletteFooter testId="quick-open-footer" note={note} />}
    </PaletteDialog>
  );
}
