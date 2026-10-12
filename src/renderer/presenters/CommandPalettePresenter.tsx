import type { KeyboardEventHandler, Ref } from 'react';
import type { StatusKind } from '../../shared/workflow';
import {
  Icon,
  PaletteChip,
  PaletteDialog,
  PaletteFooter,
  PaletteHeading,
  PaletteInput,
  PaletteItem,
  StatusIcon,
  Text,
  type IconName,
} from '../primitives';
import styles from './CommandPalettePresenter.module.css';

export interface PaletteRowView {
  id: string;
  icon?: IconName;
  /** Issue rows show their status glyph instead of an icon. */
  status?: StatusKind;
  issueKey?: string;
  label: string;
  match?: [number, number];
  /** Where an issue matched beyond its summary. */
  excerpt?: { label: string; runs: { text: string; hit?: boolean }[] };
  meta?: string;
  keys: string[];
}

export interface PaletteSectionView {
  id: string;
  title: string;
  rows: PaletteRowView[];
}

interface CommandPalettePresenterProps {
  /** What the selection commands act on; none once removed. */
  chip?: { issueKey?: string; text: string };
  query: string;
  placeholder: string;
  inputRef?: Ref<HTMLInputElement>;
  listId: string;
  sections: PaletteSectionView[];
  activeId?: string;
  hints: { keys: string[]; label: string }[];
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
  onQueryChange,
  onKeyDown,
  onHover,
  onRun,
  onDismiss,
}: CommandPalettePresenterProps) {
  return (
    <PaletteDialog label="Command menu" onDismiss={onDismiss}>
      {chip && (
        <div className={styles.context}>
          <PaletteChip issueKey={chip.issueKey}>{chip.text}</PaletteChip>
        </div>
      )}
      <PaletteInput
        inputRef={inputRef}
        label="Type a command or search"
        placeholder={placeholder}
        value={query}
        listId={listId}
        activeId={activeId}
        onChange={onQueryChange}
        onKeyDown={onKeyDown}
      />
      <div className={styles.list} id={listId} role="listbox">
        {sections.length === 0 && (
          <div className={styles.empty}>
            <Text variant="meta">No matching commands or issues</Text>
          </div>
        )}
        {sections.map((section) => (
          <div key={section.id} role="group" aria-label={section.title}>
            <PaletteHeading>{section.title}</PaletteHeading>
            {section.rows.map((row) => (
              <PaletteItem
                key={row.id}
                id={row.id}
                lead={
                  row.status ? (
                    <StatusIcon kind={row.status} />
                  ) : row.icon ? (
                    <Icon name={row.icon} size="lg" />
                  ) : undefined
                }
                issueKey={row.issueKey}
                label={row.label}
                match={row.match}
                excerpt={row.excerpt}
                meta={row.meta}
                keys={row.keys}
                active={row.id === activeId}
                onPointerMove={() => {
                  if (row.id !== activeId) onHover(row.id);
                }}
                onSelect={() => onRun(row.id)}
              />
            ))}
          </div>
        ))}
      </div>
      <PaletteFooter hints={hints} />
    </PaletteDialog>
  );
}
