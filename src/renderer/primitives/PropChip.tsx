import type { ReactNode } from 'react';
import type {
  EpicTone,
  PriorityLevel,
  StatusKind,
} from '../../shared/workflow';
import styles from './PropChip.module.css';

export type { PriorityLevel };

/**
 * What the leading dot means: a status, a priority or an epic; `plain` is a
 * quiet dot that means nothing more (a date: `● Target 14 Nov`).
 */
export type PropDot =
  | { status: StatusKind }
  | { priority: PriorityLevel }
  | { epic: EpicTone }
  | { plain: true };

function dotClass(dot: PropDot) {
  if ('plain' in dot) return '';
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
  mark,
  children,
}: {
  dot?: PropDot;
  /** An `Avatar size="xs"` in place of the dot. */
  avatar?: ReactNode;
  /** Tooltip ("Assignee", "Priority"). */
  title?: string;
  /** A mark after the value (a change not in Jira yet: `SyncMark`). */
  mark?: ReactNode;
  children: ReactNode;
}) {
  return (
    <span className={styles.chip} title={title}>
      {avatar ?? (dot && <span className={`${styles.dot} ${dotClass(dot)}`} />)}
      <span className={styles.text}>{children}</span>
      {mark}
    </span>
  );
}

/** The dot alone, before a value elsewhere (the issue page's Details). */
export function PropDotMark({ dot }: { dot: PropDot }) {
  return (
    <span className={`${styles.dot} ${dotClass(dot)}`} aria-hidden="true" />
  );
}
