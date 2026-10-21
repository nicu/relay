import type { DragEvent, ReactNode } from 'react';
import { Checkbox } from './Checkbox';
import { Icon } from './Icon';
import styles from './SettingsLines.module.css';

/**
 * One quick action in Settings' checklist: a grip, its box and name, and a
 * quiet note on the right (`needs code`); dragged to reorder, with a line
 * where it would drop.
 */
export function QuickActionRow({
  label,
  note,
  checked,
  onChange,
  dragging,
  drop,
  onDragStart,
  onDragOver,
  onDragLeave,
  onDrop,
  onDragEnd,
  onMove,
}: {
  label: string;
  note?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  dragging?: boolean;
  drop?: 'before' | 'after' | null;
  onDragStart: (event: DragEvent<HTMLDivElement>) => void;
  onDragOver: (event: DragEvent<HTMLDivElement>) => void;
  onDragLeave: () => void;
  onDrop: (event: DragEvent<HTMLDivElement>) => void;
  onDragEnd: () => void;
  /** ⌥↑ / ⌥↓ on the row: one place up (-1) or down (1). */
  onMove?: (by: -1 | 1) => void;
}) {
  const className = [
    styles.line,
    dragging && styles.dragging,
    drop === 'before' && styles.dropBefore,
    drop === 'after' && styles.dropAfter,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div
      className={className}
      draggable
      onDragStart={onDragStart}
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
      onDragEnd={onDragEnd}
      onKeyDown={(event) => {
        if (!onMove || !event.altKey || event.metaKey || event.ctrlKey) return;
        if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
        event.preventDefault();
        onMove(event.key === 'ArrowUp' ? -1 : 1);
      }}
    >
      <span className={styles.grip}>
        <Icon name="grip" size="sm" />
      </span>
      <Checkbox checked={checked} onChange={onChange}>
        {label}
      </Checkbox>
      {note && <span className={styles.note}>{note}</span>}
    </div>
  );
}

/** A list's last line: a quiet "+ Custom prompt…" or "+ Add…" that adds one. */
export function SettingsLineAdd({
  children,
  onClick,
}: {
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`${styles.line} ${styles.add}`}
      onClick={onClick}
    >
      <span className={styles.grip} />
      <span className={styles.plus}>
        <Icon name="plus" size="xs" />
      </span>
      {children}
    </button>
  );
}

/**
 * A linked repository and how the Assistant matches it: its icon and name
 * in mono, the match on the right ("matched for PAY · auto").
 */
export function RepoMatchRow({
  name,
  note,
  onClick,
}: {
  name: string;
  note: string;
  /** Opens where it is edited. */
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={`${styles.line} ${styles.repo}`}
      onClick={onClick}
    >
      <span className={styles.repoIcon}>
        <Icon name="branch" size="sm" />
      </span>
      <span className={styles.repoName}>{name}</span>
      <span className={styles.note}>{note}</span>
    </button>
  );
}

/** Rows of the checklist or the repository list, edge to edge in their card. */
export function SettingsLines({
  rowId,
  children,
}: {
  /** The settings row it draws, so ⌘K and links scroll to it. */
  rowId: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.lines} data-setting-row={rowId}>
      {children}
    </div>
  );
}
