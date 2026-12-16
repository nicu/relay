import type { KeyboardEventHandler, ReactNode, Ref } from 'react';
import {
  MenuEmpty,
  MenuMore,
  MenuRows,
  MenuSurface,
  MenuVirtualRow,
  PaletteHeading,
  PaletteItem,
  PaletteSeparator,
  type FloatingAnchor,
} from '../primitives';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import type { MenuRowView } from '../view-models/menuRows';

/** One level of a menu: its field when it has one, and its rows. */
export function MenuLevelPresenter({
  anchor,
  follow,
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
  virtual,
  onRowPointerMove,
  onRowSelect,
  onRowToggle,
}: {
  anchor: FloatingAnchor;
  /** Follows its anchor as it moves (`MenuOptions.follow`). */
  follow: boolean;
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
  /**
   * Its rows read in pages (`MenuOptions.pages`): only those in view drawn,
   * each at its place, and a spinner while the next page comes.
   */
  virtual?: {
    items: { index: number; key: string }[];
    totalSize: number;
    offsetOf: (index: number) => number;
    measureRef: (element: HTMLElement | null) => void;
    loading: boolean;
  };
  onRowPointerMove: (index: number) => void;
  onRowSelect: (index: number) => void;
  onRowToggle: (index: number) => void;
}) {
  const draw = (row: MenuRowView) => {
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
        testId={row.testId}
        menu
        submenu={row.submenu}
        checked={row.checked}
        disabled={row.disabled}
        lead={row.lead}
        issueKey={row.issueKey}
        keyMark={
          row.issueKey && (
            <IssueKeyPresenter
              testId="menu-item-issue-key"
              issueKey={row.issueKey}
            />
          )
        }
        label={row.label}
        match={row.match}
        path={row.path}
        meta={row.meta}
        metaMono={row.metaMono}
        metaTitle={row.metaTitle}
        metaYields={row.metaYields}
        status={row.status}
        keys={row.keys}
        active={row.active}
        onPointerMove={() => onRowPointerMove(row.index)}
        onSelect={() => onRowSelect(row.index)}
        onToggle={row.toggle ? () => onRowToggle(row.index) : undefined}
      />
    );
  };
  return (
    <MenuSurface
      virtual={!!virtual}
      anchor={anchor}
      follow={follow}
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
      {virtual ? (
        <>
          <MenuRows size={virtual.totalSize}>
            {virtual.items.map((item) => (
              <MenuVirtualRow
                key={item.key}
                rowKey={item.key}
                start={virtual.offsetOf(item.index)}
                measureRef={virtual.measureRef}
              >
                {draw(rows[item.index])}
              </MenuVirtualRow>
            ))}
          </MenuRows>
          {virtual.loading && <MenuMore />}
        </>
      ) : (
        rows.map(draw)
      )}
    </MenuSurface>
  );
}
