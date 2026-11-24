import type { EpicTone, StatusKind } from '../../shared/workflow';
import {
  Chip,
  Dot,
  Icon,
  type IconName,
  PaletteHeading,
  PaletteItem,
  StatusIcon,
  Text,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import styles from './PaletteListPresenter.module.css';
import { IssueKeyPresenter } from './IssueKeyPresenter';

export interface PaletteListRowView {
  id: string;
  icon?: IconName;
  /** Issue rows show their status glyph instead of an icon. */
  status?: StatusKind;
  issueKey?: string;
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
  label: string;
  match?: [number, number];
  /** Where an issue matched beyond its summary. */
  excerpt?: { label: string; runs: { text: string; hit?: boolean }[] };
  epic?: { name: string; tone: EpicTone };
  /** Has a tab, or is pinned: a dot or a star before `meta`. */
  mark?: 'open' | 'pinned';
  meta?: string;
  /** Shortcut, one key cap each. */
  keys?: string[];
}

export interface PaletteListSectionView<
  Row extends PaletteListRowView = PaletteListRowView,
> {
  id: string;
  title: string;
  rows: Row[];
}

/**
 * The ⌘K and ⌘P result list: sectioned rows driven from the input through
 * `aria-activedescendant` (row ids are the option ids), or the empty note.
 */
export function PaletteListPresenter({
  listId,
  sections,
  activeId,
  empty,
  onHover,
  onRun,
  flushTop,
}: {
  listId: string;
  sections: PaletteListSectionView[];
  activeId?: string;
  /** Shown when no section has rows. */
  empty: string;
  onHover: (id: string) => void;
  onRun: (id: string) => void;
  /** What sits above keeps the gap (Go to issue's pills), so scrolled rows never touch it. */
  flushTop?: boolean;
}) {
  return (
    <div
      data-testid="palette-list"
      className={`${styles.list} ${flushTop ? styles.flushTop : ''}`}
      id={listId}
      role="listbox"
    >
      {sections.length === 0 && (
        <div className={styles.empty}>
          <Text testId="palette-list-empty" variant="meta">
            {empty}
          </Text>
        </div>
      )}
      {sections.map((section) => (
        <div
          data-testid="palette-section"
          data-section-id={section.id}
          key={section.id}
          role="group"
          aria-label={section.title}
        >
          <PaletteHeading testId="palette-heading">
            {section.title}
          </PaletteHeading>
          {section.rows.map((row) => (
            <PaletteItem
              testId={{ id: 'palette-item', 'data-item-id': row.id }}
              key={row.id}
              id={row.id}
              lead={
                row.status ? (
                  <StatusIcon kind={row.status} />
                ) : row.icon ? (
                  <Icon name={row.icon} size="md" />
                ) : undefined
              }
              issueKey={row.issueKey}
              keyMark={
                row.issueKey && (
                  <IssueKeyPresenter
                    testId="palette-item-key"
                    issueKey={row.issueKey}
                    type={row.type}
                  />
                )
              }
              label={row.label}
              match={row.match}
              excerpt={row.excerpt}
              aside={
                row.epic && (
                  <Chip
                    variant="outlined"
                    shape="pill"
                    size="sm"
                    lead={<Dot tone={row.epic.tone} />}
                    testId="palette-item-epic"

                    title={row.epic.name}
                  >
                    {row.epic.name}
                  </Chip>
                )
              }
              mark={row.mark}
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
  );
}
