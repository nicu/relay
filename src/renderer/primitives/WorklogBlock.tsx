import type { ReactNode } from 'react';
import type { EpicTone } from '../../shared/workflow';
import styles from './WorklogBlock.module.css';

interface WorklogBlockProps {
  /** Epic identity tint; untinted without an epic. */
  tone?: EpicTone;
  /** One line, tighter padding (short blocks). */
  compact?: boolean;
  selected?: boolean;
  focused?: boolean;
  /** Proposed, not logged: a timesheet draft, drawn dashed and fainter. */
  draft?: boolean;
  children: ReactNode;
}

/** A block of logged (or `draft`: proposed) time on the calendar, tinted by its epic. Fills its slot. */
export function WorklogBlock({
  tone,
  compact,
  selected,
  focused,
  draft,
  children,
}: WorklogBlockProps) {
  const className = [
    styles.block,
    tone ? styles[`epic${tone}`] : styles.plain,
    compact && styles.compact,
    selected && styles.selected,
    focused && styles.focused,
    draft && styles.draft,
  ]
    .filter(Boolean)
    .join(' ');
  return <div className={className}>{children}</div>;
}
