import type { KeyboardEventHandler, ReactNode, Ref } from 'react';
import { Floating, type FloatingAnchor } from './Floating';
import styles from './Menu.module.css';
import { Spinner } from './Spinner';

/**
 * A menu's panel in the window's top layer (`Floating`): the popover's
 * look, a search field on top when it has one, then its rows, which scroll
 * when they don't fit. The keyboard goes to `onKeyDown` (the field's, or
 * the list's when there's no field).
 */
export function MenuSurface({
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
  children,
}: {
  anchor: FloatingAnchor;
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
  return (
    <Floating
      anchor={anchor}
      label={label}
      className={wide ? `${styles.menu} ${styles.wide}` : styles.menu}
      onDismiss={onDismiss}
    >
      {banner && <div className={styles.banner}>{banner}</div>}
      {search && (
        <div className={styles.searchRow}>
          <div className={styles.field}>
            <input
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
            {search.busy && <Spinner label="Searching" quiet />}
          </div>
        </div>
      )}
      <div
        ref={listRef}
        id={listId}
        role="listbox"
        aria-label={label}
        aria-activedescendant={search ? undefined : activeId}
        tabIndex={search ? undefined : -1}
        className={styles.list}
        onKeyDown={search ? undefined : onKeyDown}
      >
        {children}
      </div>
    </Floating>
  );
}

/** What a menu says when its field matches nothing. */
export function MenuEmpty({ children }: { children: ReactNode }) {
  return <div className={styles.empty}>{children}</div>;
}
