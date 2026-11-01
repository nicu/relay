import type { KeyboardEventHandler, ReactNode, Ref } from 'react';
import {
  MenuEmpty,
  MenuSurface,
  PaletteHeading,
  PaletteItem,
  PaletteSeparator,
  type FloatingAnchor,
} from '../primitives';

/** A menu's row; `index` is its place among the level's rows. */
export type MenuRowView =
  | { kind: 'separator'; index: number }
  | { kind: 'heading'; index: number; text: string }
  | {
      kind: 'item';
      index: number;
      id: string;
      submenu: boolean;
      checked?: boolean;
      disabled: boolean;
      lead?: ReactNode;
      issueKey?: string;
      label: string;
      match?: [number, number];
      /** Where it lives, quieter and shortening; what was found stays whole. */
      path?: string;
      meta?: string;
      metaMono?: boolean;
      status?: ReactNode;
      keys: string[];
      active: boolean;
    };

/** One level of a menu: its field when it has one, and its rows. */
export function MenuLevelPresenter({
  anchor,
  label,
  search,
  listId,
  activeId,
  listRef,
  onKeyDown,
  onDismiss,
  banner,
  wide,
  empty,
  rows,
  onRowPointerMove,
  onRowSelect,
}: {
  anchor: FloatingAnchor;
  label: string;
  search?: {
    value: string;
    placeholder: string;
    busy: boolean;
    onChange: (value: string) => void;
  };
  listId: string;
  activeId?: string;
  listRef: Ref<HTMLDivElement>;
  onKeyDown: KeyboardEventHandler<HTMLElement>;
  onDismiss: () => void;
  banner?: ReactNode;
  wide: boolean;
  /** Shown when it has no rows at all. */
  empty?: string;
  rows: MenuRowView[];
  onRowPointerMove: (index: number) => void;
  onRowSelect: (index: number) => void;
}) {
  return (
    <MenuSurface
      anchor={anchor}
      label={label}
      search={search}
      listId={listId}
      activeId={activeId}
      listRef={listRef}
      onKeyDown={onKeyDown}
      onDismiss={onDismiss}
      banner={banner}
      wide={wide}
    >
      {empty && <MenuEmpty>{empty}</MenuEmpty>}
      {rows.map((row) => {
        if (row.kind === 'separator') {
          return <PaletteSeparator key={row.index} />;
        }
        if (row.kind === 'heading') {
          return (
            <PaletteHeading key={row.index} menu>
              {row.text}
            </PaletteHeading>
          );
        }
        return (
          <PaletteItem
            key={row.index}
            id={row.id}
            menu
            submenu={row.submenu}
            checked={row.checked}
            disabled={row.disabled}
            lead={row.lead}
            issueKey={row.issueKey}
            label={row.label}
            match={row.match}
            path={row.path}
            meta={row.meta}
            metaMono={row.metaMono}
            status={row.status}
            keys={row.keys}
            active={row.active}
            onPointerMove={() => onRowPointerMove(row.index)}
            onSelect={() => onRowSelect(row.index)}
          />
        );
      })}
    </MenuSurface>
  );
}
