import type { KeyboardEventHandler, ReactNode, Ref } from 'react';
import { Floating, type FloatingAnchor } from './Floating';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './Menu.module.css';
import { Spinner } from './Spinner';

/**
 * A menu's panel in the window's top layer (`Floating`): the popover's
 * look, a search field on top when it has one, then its rows, which scroll
 * when they don't fit. The keyboard goes to `onKeyDown` (the field's, or
 * the list's when there's no field).
 */
export function MenuSurface({
  testId,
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
  virtual,
  children,
}: {
  testId?: TestId;
  /** Its rows are placed (`MenuRows`): their padding is in the layout. */
  virtual?: boolean;
  anchor: FloatingAnchor;
  /** Follows its anchor as it moves; else stays where it opened. */
  follow?: boolean;
  label: string;
  /** Drawn over the rows (a draft's summary). */
  banner?: ReactNode;
  /** Wider than its rows ask (one with a summary, a submenu of long rows). */
  wide?: boolean;
  /** A field that filters the rows (long menus: people, versions). */
  search?: {
    value: string;
    placeholder: string;
    onChange: (value: string) => void;
    /** A search is on its way: a spinner at the field's end. */
    busy?: boolean;
  };
  listId: string;
  activeId?: string;
  listRef?: Ref<HTMLDivElement>;
  onKeyDown: KeyboardEventHandler<HTMLElement>;
  onDismiss: () => void;
  children: ReactNode;
}) {
  const target = testId ?? deriveTestId('menu', label);
  return (
    <Floating
      testId={target}
      anchor={anchor}
      follow={follow}
      label={label}
      className={wide ? `${styles.menu} ${styles.wide}` : styles.menu}
      onDismiss={onDismiss}
    >
      {banner && (
        <div
          {...testAttrs(testPart(target, 'banner'))}
          className={styles.banner}
        >
          {banner}
        </div>
      )}
      {search && (
        <div className={styles.searchRow}>
          <div className={styles.field}>
            <input
              {...testAttrs(testPart(target, 'search'))}
              type="text"
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={activeId}
              aria-label={search.placeholder}
              className={styles.search}
              placeholder={search.placeholder}
              value={search.value}
              spellCheck={false}
              autoFocus
              data-autofocus
              onChange={(event) => search.onChange(event.target.value)}
              onKeyDown={onKeyDown}
            />
            {search.busy && <Spinner label="Searching…" quiet />}
          </div>
        </div>
      )}
      <div
        {...testAttrs(testPart(target, 'list'))}
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={label}
        aria-activedescendant={search ? undefined : activeId}
        tabIndex={search ? undefined : -1}
        className={virtual ? `${styles.list} ${styles.virtual}` : styles.list}
        onKeyDown={search ? undefined : onKeyDown}
      >
        {children}
      </div>
    </Floating>
  );
}

/** What a menu says when its field matches nothing. */
export function MenuEmpty({
  testId,
  children,
}: {
  testId?: TestId;
  children: ReactNode;
}) {
  return (
    <div {...testAttrs(testId, 'menu-empty')} className={styles.empty}>
      {children}
    </div>
  );
}

/**
 * A long menu's rows as a block their full height (`size`), each drawn at
 * its place (`MenuVirtualRow`) only while near the view.
 */
export function MenuRows({
  size,
  children,
}: {
  size: number;
  children: ReactNode;
}) {
  return (
    <div className={styles.rows} style={{ height: size }}>
      {children}
    </div>
  );
}

/** One of `MenuRows`' rows, at `start`, measured once drawn. */
export function MenuVirtualRow({
  rowKey,
  start,
  measureRef,
  children,
}: {
  rowKey: string;
  start: number;
  measureRef: (element: HTMLElement | null) => void;
  children: ReactNode;
}) {
  return (
    <div
      ref={measureRef}
      data-virtual-key={rowKey}
      className={styles.placed}
      style={{ transform: `translateY(${start}px)` }}
    >
      {children}
    </div>
  );
}

/** Under a long menu's rows while its next page comes. */
export function MenuMore() {
  return (
    <div className={styles.more}>
      <Spinner label="Loading more…" quiet />
    </div>
  );
}
