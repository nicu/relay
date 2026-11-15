import type {
  FocusEventHandler,
  KeyboardEventHandler,
  MouseEvent,
  ReactNode,
  Ref,
} from 'react';
import { testAttrs } from '../primitives';
import styles from './VirtualListLayout.module.css';

export interface VirtualRowSlot {
  key: string;
  id: string;
  start: number;
  /** Fixed height; omitted for measured rows, which size to their content. */
  height?: number;
  measureRef?: (element: HTMLElement | null) => void;
  aria: {
    role: 'option' | 'treeitem';
    selected: boolean;
    level?: number;
    expanded?: boolean;
  };
  onMouseDown: (event: MouseEvent) => void;
  onMouseMove: () => void;
  onDoubleClick: () => void;
  onContextMenu?: (event: MouseEvent) => void;
  content: ReactNode;
  /** Just joined the list: it fades in. */
  arrived?: boolean;
}

interface VirtualListLayoutProps {
  scrollRef: Ref<HTMLDivElement>;
  role: 'listbox' | 'tree';
  label: string;
  multiselectable: boolean;
  activeDescendant?: string;
  totalSize: number;
  rows: VirtualRowSlot[];
  /**
   * Rows pinned to the top (the current group's header, a tree row's
   * parents), outermost first, each at its `top` in the stack.
   */
  sticky?: readonly {
    key: string;
    content: ReactNode;
    top: number;
    height: number;
    onMouseDown: (event: MouseEvent) => void;
  }[];
  /** `cards`: rows sit inside a side margin, as in board columns. */
  inset?: 'none' | 'cards';
  /** No scroll of its own: as tall as its rows, in an outer scroller. */
  outerScroll?: boolean;
  /** Find in page searches its items from data, not its DOM. */
  findSource?: boolean;
  /** Shown instead of the rows when there are none. */
  empty?: ReactNode;
  onKeyDown: KeyboardEventHandler;
  onFocus: FocusEventHandler;
  onBlur: FocusEventHandler;
  onMouseLeave: () => void;
  /** Any press inside, before rows or controls stop it. */
  onMouseDownCapture?: () => void;
  /** Takes focus when the float it's in opens (`Floating`, a picker's list). */
  autoFocus?: boolean;
}

/**
 * A focusable scroll viewport with absolutely placed rows: only the rows near
 * the viewport exist in the DOM, the spacer keeps the full scroll height.
 */
export function VirtualListLayout({
  autoFocus,
  scrollRef,
  role,
  label,
  multiselectable,
  activeDescendant,
  totalSize,
  rows,
  sticky,
  inset = 'none',
  outerScroll,
  findSource,
  empty,
  onKeyDown,
  onFocus,
  onBlur,
  onMouseLeave,
  onMouseDownCapture,
}: VirtualListLayoutProps) {
  return (
    <div
      {...testAttrs(undefined, 'list', label)}
      ref={scrollRef}
      className={
        outerScroll ? `${styles.viewport} ${styles.outer}` : styles.viewport
      }
      role={role}
      aria-label={label}
      aria-multiselectable={multiselectable}
      aria-activedescendant={activeDescendant}
      tabIndex={0}
      data-page-keys
      data-autofocus={autoFocus || undefined}
      data-find-source={findSource || undefined}
      onKeyDown={onKeyDown}
      onFocus={onFocus}
      onBlur={onBlur}
      onMouseLeave={onMouseLeave}
      onMouseDownCapture={onMouseDownCapture}
    >
      {sticky && sticky.length > 0 && (
        <div className={styles.stickyTrack} aria-hidden="true">
          {sticky.map((row, index) => (
            <div
              key={row.key}
              className={styles.sticky}
              data-virtual-sticky
              style={{
                transform: `translateY(${row.top}px)`,
                height: row.height,
                // Outer rows over inner ones as they're pushed up.
                zIndex: sticky.length - index,
              }}
              onMouseDown={row.onMouseDown}
            >
              {row.content}
            </div>
          ))}
        </div>
      )}
      {rows.length === 0 && empty ? (
        <div data-testid="list-empty" className={styles.empty}>
          {empty}
        </div>
      ) : (
        <div
          className={
            inset === 'cards'
              ? `${styles.spacer} ${styles.cards}`
              : styles.spacer
          }
          style={{ height: totalSize }}
        >
          {rows.map((row) => (
            <div
              data-testid="virtual-row"
              key={row.key}
              id={row.id}
              ref={row.measureRef}
              data-virtual-key={row.key}
              className={
                row.arrived ? `${styles.row} ${styles.arrived}` : styles.row
              }
              style={{
                transform: `translateY(${row.start}px)`,
                height: row.height,
              }}
              role={row.aria.role}
              aria-selected={row.aria.selected}
              aria-level={row.aria.level}
              aria-expanded={row.aria.expanded}
              onMouseDown={row.onMouseDown}
              onMouseMove={row.onMouseMove}
              onDoubleClick={row.onDoubleClick}
              onContextMenu={row.onContextMenu}
            >
              {row.content}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
