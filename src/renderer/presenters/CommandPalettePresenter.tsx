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
import {
  PaletteListPresenter,
  type PaletteListRowView,
  type PaletteListSectionView,
} from './PaletteListPresenter';

export interface PaletteRowView extends Omit<
  PaletteListRowView,
  'epic' | 'mark' | 'keys'
> {
  keys: string[];
}

export type PaletteSectionView = PaletteListSectionView<PaletteRowView>;

interface CommandPalettePresenterProps {
  /** What the selection commands act on; none once removed. */
  chip?: { issueKey?: string; type?: IssueTypeView; text: string };
  query: string;
  placeholder: string;
  inputRef?: Ref<HTMLInputElement>;
  listId: string;
  sections: PaletteSectionView[];
  activeId?: string;
  /** The key bar; none while key hints are hidden (⌘/). */
  hints?: { keys: string[]; label: string }[];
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
  hints,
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
        empty="No matching commands or issues"
        onHover={onHover}
        onRun={onRun}
      />
      {hints && (
        <PaletteFooter
          testId="command-palette-footer"
          hints={hints}
          note={note}
        />
      )}
    </PaletteDialog>
  );
}
