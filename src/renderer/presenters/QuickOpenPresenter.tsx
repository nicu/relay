import type { KeyboardEventHandler } from 'react';
import { PaletteDialog, PaletteFooter, PaletteInput } from '../primitives';
import { pillDomId } from '../view-models/quickOpenPills';
import {
  PaletteListPresenter,
  type PaletteListRowView,
  type PaletteListSectionView,
} from './PaletteListPresenter';
import styles from './QuickOpenPresenter.module.css';
import {
  SearchPillsPresenter,
  type SearchPillView,
} from './SearchPillsPresenter';

export interface QuickOpenRowView extends Omit<
  PaletteListRowView,
  'icon' | 'keys'
> {
  /**
   * Rows that aren't an issue: look up a key in Jira, complete a search
   * operator, all the operators, a person to pick.
   */
  icon?: 'search' | 'filter' | 'info' | 'person';
  /** When it was last opened ("2h"), or a note. */
  meta?: string;
}

export type QuickOpenSectionView = PaletteListSectionView<QuickOpenRowView>;

/** ⌘P Go to issue (reference/issue-page 5, 6): recent first, then matches. */
export function QuickOpenPresenter({
  query,
  pills,
  pillCursor,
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
  inline,
}: {
  query: string;
  /** The pills under the field, in groups (where, who, which). */
  pills: SearchPillView[][];
  /** The pill Tab is on. */
  pillCursor?: string;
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
  /** The spotlight's window: the palette is its whole content (`glass` over native glass). */
  inline?: 'glass' | 'solid';
}) {
  return (
    <PaletteDialog
      testId="quick-open"
      label="Go to issue"
      inline={inline}
      onDismiss={onDismiss}
    >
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
        empty="No matching issues"
        flushTop
        onHover={onHover}
        onRun={onRun}
      />
      {note && <PaletteFooter testId="quick-open-footer" note={note} />}
    </PaletteDialog>
  );
}
