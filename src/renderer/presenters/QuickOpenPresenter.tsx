import type { KeyboardEventHandler } from 'react';
import type { EpicTone, StatusKind } from '../../shared/workflow';
import {
  Chip,
  Icon,
  PaletteDialog,
  PaletteFooter,
  PaletteHeading,
  PaletteInput,
  PaletteItem,
  StatusIcon,
  Swatch,
  Text,
} from '../primitives';
import styles from './QuickOpenPresenter.module.css';

export interface QuickOpenRowView {
  id: string;
  issueKey?: string;
  status?: StatusKind;
  /** Rows that aren't an issue (look up a key in Jira). */
  icon?: 'search';
  label: string;
  match?: [number, number];
  epic?: { name: string; tone: EpicTone };
  /** Has a tab, or is pinned: a dot or a star before `meta`. */
  mark?: 'open' | 'pinned';
  /** When it was last opened ("2h"), or a note. */
  meta?: string;
}

export interface QuickOpenSectionView {
  id: string;
  title: string;
  rows: QuickOpenRowView[];
}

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
}: {
  query: string;
  filter: QuickOpenFilter;
  listId: string;
  sections: QuickOpenSectionView[];
  activeId?: string;
  hints: { keys: string[]; label: string }[];
  note?: string;
  placeholder: string;
  onQueryChange: (query: string) => void;
  onFilterChange: (filter: QuickOpenFilter) => void;
  onKeyDown: KeyboardEventHandler<HTMLInputElement>;
  onHover: (id: string) => void;
  onRun: (id: string) => void;
  onDismiss: () => void;
}) {
  return (
    <PaletteDialog label="Go to issue" onDismiss={onDismiss}>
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
      <div className={styles.list} id={listId} role="listbox">
        {sections.length === 0 && (
          <div className={styles.empty}>
            <Text variant="meta">No matching issues</Text>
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
                aside={
                  row.epic && (
                    <>
                      <Swatch tone={row.epic.tone} />
                      {row.epic.name}
                    </>
                  )
                }
                mark={row.mark}
                meta={row.meta}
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
      <PaletteFooter hints={hints} note={note} />
    </PaletteDialog>
  );
}
