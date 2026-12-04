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
  /** Its one line centred in the block's height (a month's fixed-height chip). */
  centered?: boolean;
  selected?: boolean;
  focused?: boolean;
  /** Proposed, not logged: a timesheet draft, drawn dashed and fainter. */
  draft?: boolean;
  /** A timer's entry: a thin solid edge, the accent's while it runs. */
  timer?: 'running' | 'stopped';
  children: ReactNode;
}

/** A block of logged (or `draft`: proposed) time on the calendar, tinted by its epic. Fills its slot. */
export function WorklogBlock({
  testId,
  tone,
  compact,
  centered,
  selected,
  focused,
  draft,
  timer,
  children,
}: WorklogBlockProps) {
  const className = [
    styles.block,
    tone ? styles[`epic${tone}`] : styles.plain,
    compact && styles.compact,
    centered && styles.centered,
    selected && styles.selected,
    focused && styles.focused,
    draft && styles.draft,
    timer && styles.timer,
    timer === 'running' && styles.running,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <div {...testAttrs(testId, 'worklog-block')} className={className}>
      {children}
    </div>
  );
}
