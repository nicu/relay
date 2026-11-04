import type { KeyboardEvent, ReactNode } from 'react';
import { useTokenPx } from '../hooks/useTokenPx';
import { GroupHeaderPresenter } from '../presenters/GroupHeaderPresenter';
import {
  VirtualListContainer,
  type VirtualListItemState,
} from './VirtualListContainer';

/** A group's header among a Product list's rows. */
export interface KnowledgeGroupRow {
  kind: 'group';
  key: string;
  title: string;
  count: number;
  detail?: string;
}

/**
 * The Product page's lists (a concept's Now, History, Discussed and Code,
 * a release, the Glossary, Conflicts): the shared virtual list with rows
 * that wrap (measured), group headers that take the cursor but not the
 * selection, one picked row (the evidence in the side panel, the concept
 * or conflict the keys act on), ↑↓ to move it, ↵ to open it.
 */
export function KnowledgeListContainer<
  Row extends { kind: string; key: string },
>({
  rows,
  label,
  selected,
  onSelect,
  onClear,
  onActivate,
  onKeyDown,
  onRowMenu,
  getLabel,
  renderRow,
  empty,
}: {
  rows: readonly Row[];
  label: string;
  /** The picked row's key. */
  selected: string | null;
  /** The cursor moved onto a row, or it was clicked. */
  onSelect: (row: Row) => void;
  /** Esc, with a row picked: nothing is. */
  onClear?: () => void;
  /** ↵ or a double click. */
  onActivate?: (row: Row) => void;
  /** The view's keys, with the row under the cursor; true when handled. */
  onKeyDown?: (event: KeyboardEvent, row: Row | undefined) => boolean;
  onRowMenu?: (row: Row, at: { x: number; y: number } | undefined) => void;
  getLabel?: (row: Row) => string;
  renderRow: (row: Row, state: VirtualListItemState) => ReactNode;
  empty: ReactNode;
}) {
  const rowHeight = useTokenPx('--row-h');
  const headerHeight = useTokenPx('--group-header-h');
  const byKey = new Map(rows.map((row) => [row.key, row]));
  return (
    <VirtualListContainer<Row>
      items={rows}
      getKey={(row) => row.key}
      estimateSize={(row) =>
        row.kind === 'group' ? headerHeight : rowHeight * 2
      }
      measure
      multiple={false}
      isSelectable={(row) => row.kind !== 'group'}
      skipUnselectable
      label={label}
      getLabel={getLabel}
      selection={selected ? new Set([selected]) : new Set<string>()}
      onSelectionChange={(next) => {
        const [key] = next;
        if (!key) {
          onClear?.();
          return;
        }
        const row = byKey.get(key);
        if (row && key !== selected) onSelect(row);
      }}
      onActivate={(keys) => {
        const row = keys[0] ? byKey.get(keys[0]) : undefined;
        if (row) onActivate?.(row);
      }}
      onItemContextMenu={onRowMenu}
      onKeyDown={(event, navigation) =>
        onKeyDown?.(event, rows[navigation.focusedIndex]) ?? false
      }
      empty={empty}
      renderItem={(row, state) => {
        if (row.kind === 'group') {
          const group = row as unknown as KnowledgeGroupRow;
          return (
            <GroupHeaderPresenter
              title={group.title}
              count={group.count}
              detail={group.detail}
              focused={state.focused}
            />
          );
        }
        return renderRow(row, state);
      }}
    />
  );
}
