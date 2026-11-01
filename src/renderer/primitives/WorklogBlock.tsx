import type { ReactNode } from 'react';
import type { EpicTone } from '../../shared/workflow';
import { testAttrs, type TestId } from './testId';
import styles from './WorklogBlock.module.css';

interface WorklogBlockProps {
  testId?: TestId;
  /** Epic identity tint; untinted without an epic. */
  tone?: EpicTone;
  /** One line, tighter padding (short blocks). */
  compact?: boolean;
  /** A compact block taller than its line (a month chip sized by its time): the line at the top. */
  top?: boolean;
  selected?: boolean;
  focused?: boolean;
  /** Proposed, not logged: a timesheet draft, drawn dashed and fainter. */
  draft?: boolean;
  children: ReactNode;
}

/** A block of logged (or `draft`: proposed) time on the calendar, tinted by its epic. Fills its slot. */
export function WorklogBlock({
  testId,
  tone,
  compact,
  top,
  selected,
  focused,
  draft,
  children,
}: WorklogBlockProps) {
  const className = [
    styles.block,
    tone ? styles[`epic${tone}`] : styles.plain,
    compact && styles.compact,
    top && styles.top,
    selected && styles.selected,
    focused && styles.focused,
    draft && styles.draft,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(testId, 'worklog-block')} className={className}>
      {children}
    </div>
  );
}
