import type { KeyboardEventHandler, Ref } from 'react';
import {
  PaletteChip,
  PaletteDialog,
  PaletteFooter,
  PaletteInput,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './CommandPalettePresenter.module.css';
import { PaletteListPresenter } from './PaletteListPresenter';
import type { PaletteSectionView } from '../view-models/commandPalette';

interface CommandPalettePresenterProps {
  /** What the selection commands act on; none once removed. */
  chip?: { issueKey?: string; type?: IssueTypeView; text: string };
  query: string;
  placeholder: string;
  inputRef?: Ref<HTMLInputElement>;
  listId: string;
  sections: PaletteSectionView[];
  activeId?: string;
  /** A tip at the key bar's far right (search operators). */
  note?: string;
  onQueryChange: (query: string) => void;
  onKeyDown: KeyboardEventHandler<HTMLInputElement>;
  onHover: (id: string) => void;
  onRun: (id: string) => void;
  onDismiss: () => void;
}

/** The ⌘K command menu: chip, query, sectioned results, key legend. */
export function CommandPalettePresenter({
  chip,
  query,
  placeholder,
  inputRef,
  listId,
  sections,
  activeId,
  note,
  onQueryChange,
  onKeyDown,
  onHover,
  onRun,
  onDismiss,
}: CommandPalettePresenterProps) {
  return (
    <PaletteDialog
      testId="command-palette"
      label="Command menu"
      onDismiss={onDismiss}
    >
      {chip && (
        <div className={styles.context}>
          <PaletteChip
            testId="command-palette-chip"
            lead={
              chip.issueKey && (
                <IssueKeyPresenter issueKey={chip.issueKey} type={chip.type} />
              )
            }
          >
            {chip.text}
          </PaletteChip>
        </div>
      )}
      <PaletteInput
        testId="command-palette-input"
        inputRef={inputRef}
        label="Type a command or search"
        placeholder={placeholder}
        value={query}
        listId={listId}
        activeId={activeId}
        onChange={onQueryChange}
        onKeyDown={onKeyDown}
      />
      <PaletteListPresenter
        listId={listId}
        sections={sections}
        activeId={activeId}
        empty={`No commands or issues match “${query.trim()}”`}
        onHover={onHover}
        onRun={onRun}
      />
      {note && <PaletteFooter testId="command-palette-footer" note={note} />}
    </PaletteDialog>
  );
}
