import type {
  CSSProperties,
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
  /**
   * Sticks at the top while its group's rows scroll (a group's header, a
   * tree row's parents): its group spans `start` to `end`, and it sticks
   * `top` below the rows that stick over it.
   */
  stick?: { start: number; end: number; top: number };
}

interface VirtualListLayoutProps {
  scrollRef: Ref<HTMLDivElement>;
  role: 'listbox' | 'tree';
  label: string;
  multiselectable: boolean;
  activeDescendant?: string;
  totalSize: number;
  rows: VirtualRowSlot[];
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
 * Deeper than any tree nests: a sticking row's z-index in its list. Local to
 * the list (its spacer is `isolation: isolate`), so it never meets the
 * page's `--z-*` scale: the list as a whole stacks as one box under the
 * page's bars, toasts and layers.
 */
const STICKY_DEPTH = 100;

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
          {rows.map((row) =>
            row.stick ? (
              <div
                key={row.key}
                className={styles.span}
                style={{
                  top: row.stick.start,
                  height: row.stick.end - row.stick.start,
                  // Outer rows over the inner ones they push.
                  zIndex: STICKY_DEPTH - (row.aria.level ?? 1),
                }}
              >
                <Row
                  row={row}
                  className={styles.sticky}
                  style={
                    {
                      '--sticky-offset': `${row.stick.top}px`,
                    } as CSSProperties
                  }
                />
              </div>
            ) : (
              <Row key={row.key} row={row} className={styles.row} />
            ),
          )}
        </div>
      )}
    </div>
  );
}

/** One row: in place by its `start`, or sticking in its group's span. */
function Row({
  row,
  className,
  style,
}: {
  row: VirtualRowSlot;
  className: string;
  style?: CSSProperties;
}) {
  const sticky = row.stick !== undefined;
  return (
    <div
      data-testid="virtual-row"
      id={row.id}
      ref={row.measureRef}
      data-virtual-key={row.key}
      data-virtual-sticky={sticky || undefined}
      className={row.arrived ? `${className} ${styles.arrived}` : className}
      style={{
        ...style,
        transform: sticky ? undefined : `translateY(${row.start}px)`,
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
  );
}
