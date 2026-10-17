import type { EpicTone, StatusKind } from '../../shared/workflow';
import {
  Avatar,
  Icon,
  IssueTypeIcon,
  PaletteHeading,
  PaletteItem,
  StatusIcon,
  Swatch,
  Text,
  type IconName,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import styles from './PaletteListPresenter.module.css';

export interface PaletteListRowView {
  id: string;
  icon?: IconName;
  /** Issue rows show their status glyph instead of an icon. */
  status?: StatusKind;
  /** People rows show their avatar instead of an icon. */
  person?: { name: string; avatarUrl?: string };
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
}: {
  listId: string;
  sections: PaletteListSectionView[];
  activeId?: string;
  /** Shown when no section has rows. */
  empty: string;
  onHover: (id: string) => void;
  onRun: (id: string) => void;
}) {
  return (
    <div className={styles.list} id={listId} role="listbox">
      {sections.length === 0 && (
        <div className={styles.empty}>
          <Text variant="meta">{empty}</Text>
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
                ) : row.person ? (
                  <Avatar
                    name={row.person.name}
                    src={row.person.avatarUrl}
                    size="sm"
                  />
                ) : row.icon ? (
                  <Icon name={row.icon} size="lg" />
                ) : undefined
              }
              issueKey={row.issueKey}
              keyLead={
                row.type && (
                  <IssueTypeIcon kind={row.type.kind} label={row.type.name} />
                )
              }
              label={row.label}
              match={row.match}
              excerpt={row.excerpt}
              aside={
                row.epic && (
                  <>
                    <Swatch tone={row.epic.tone} />
                    <span title={row.epic.name}>{row.epic.name}</span>
                  </>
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
