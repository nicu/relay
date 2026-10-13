import type { ReactNode } from 'react';
import type { EpicTone, StatusKind } from '../../shared/workflow';
import styles from './PropChip.module.css';

export type PriorityLevel = 'highest' | 'high' | 'medium' | 'low' | 'lowest';

/** What the leading dot means: a status, a priority or an epic. */
export type PropDot =
  | { status: StatusKind }
  | { priority: PriorityLevel }
  | { epic: EpicTone };

function dotClass(dot: PropDot) {
  if ('status' in dot) return styles[dot.status];
  if ('priority' in dot) return styles[`prio-${dot.priority}`];
  return styles[`epic${dot.epic}`];
}

/**
 * One of an issue's labels under its title: `● Changes requested`,
 * `(Yo) You`, `● High`, `Sprint 42`. A leading dot or avatar, or neither.
 */
export function PropChip({
  dot,
  avatar,
  title,
  children,
}: {
  dot?: PropDot;
  /** An `Avatar size="xs"` in place of the dot. */
  avatar?: ReactNode;
  /** Tooltip ("Assignee", "Priority"). */
  title?: string;
  children: ReactNode;
}) {
  return (
    <span className={styles.chip} title={title}>
      {avatar ?? (dot && <span className={`${styles.dot} ${dotClass(dot)}`} />)}
      <span className={styles.text}>{children}</span>
    </span>
  );
}

/** The dot alone, before a value elsewhere (the issue page's Details). */
export function PropDotMark({ dot }: { dot: PropDot }) {
  return (
    <span className={`${styles.dot} ${dotClass(dot)}`} aria-hidden="true" />
  );
}
