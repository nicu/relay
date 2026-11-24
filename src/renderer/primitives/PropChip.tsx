import type { ReactNode } from 'react';
import type {
  EpicTone,
  GroupTone,
  PriorityLevel,
  StatusKind,
} from '../../shared/workflow';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './PropChip.module.css';
import tones from './tones.module.css';
import { Icon, type IconName } from './Icon';
import { StatusIcon } from './StatusIcon';

export type { PriorityLevel };

/**
 * What leads the value: a status (its `StatusIcon`, as everywhere a status
 * shows), or a dot for a priority or an epic, or in a status tone (`bad`:
 * blocked, as the Blocked column's); `plain` is a quiet dot that means
 * nothing more (a date: `● Target 14 Nov`).
 */
export type PropDot =
  | { status: StatusKind }
  | { priority: PriorityLevel }
  | { epic: EpicTone }
  | { tone: GroupTone }
  | { plain: true };

function dotClass(dot: Exclude<PropDot, { status: StatusKind }>) {
  if ('plain' in dot) return tones.muted;
  if ('tone' in dot) return tones[dot.tone];
  if ('priority' in dot) return styles[`prio-${dot.priority}`];
  return tones[`epic${dot.epic}`];
}

/** A status's icon, or the dot. */
function Lead({ dot }: { dot: PropDot }) {
  if ('status' in dot) return <StatusIcon kind={dot.status} />;
  return (
    <span className={`${styles.dot} ${dotClass(dot)}`} aria-hidden="true" />
  );
}

/**
 * One of an issue's labels under its title: `● Changes requested`,
 * `(Yo) You`, `● High`, `Sprint 42`. A leading dot, avatar or icon, or
 * neither.
 */
export function PropChip({
  testId,
  dot,
  avatar,
  icon,
  title,
  mark,
  onClick,
  onRemove,
  removeLabel = 'Remove',
  children,
}: {
  testId?: TestId;
  dot?: PropDot;
  /** An `Avatar size="xs"` in place of the dot. */
  avatar?: ReactNode;
  /** An icon in place of the dot (a filter's field). */
  icon?: IconName;
  /** Tooltip ("Assignee", "Priority"). */
  title?: string;
  /** A mark after the value (a change not in Jira yet: `SyncMark`). */
  mark?: ReactNode;
  /** Set when the value can change here: a button with a hover. */
  onClick?: () => void;
  /** Set when it can be taken away: a × at its end (a filter in place). */
  onRemove?: () => void;
  /** The ×'s name and tooltip ("Remove the status filter"). */
  removeLabel?: string;
  children: ReactNode;
}) {
  const target = testId ?? deriveTestId('prop-chip', children);
  const content = (
    <>
      {avatar ??
        (icon ? <Icon name={icon} size="sm" /> : dot && <Lead dot={dot} />)}
      <span {...testAttrs(testPart(target, 'text'))} className={styles.text}>
        {children}
      </span>
      {mark}
    </>
  );
  if (onRemove) {
    return (
      <span className={`${styles.chip} ${styles.removable}`}>
        {onClick ? (
          <button
            {...testAttrs(target)}
            type="button"
            className={`${styles.part} ${styles.partPressable}`}
            title={title}
            onClick={onClick}
          >
            {content}
          </button>
        ) : (
          <span {...testAttrs(target)} className={styles.part} title={title}>
            {content}
          </span>
        )}
        <button
          {...testAttrs(testPart(target, 'remove'))}
          type="button"
          className={styles.remove}
          aria-label={removeLabel}
          title={removeLabel}
          onClick={onRemove}
        >
          <Icon name="close" size="xs" />
        </button>
      </span>
    );
  }
  return onClick ? (
    <button
      {...testAttrs(target)}
      type="button"
      className={`${styles.chip} ${styles.pressable}`}
      title={title}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <span {...testAttrs(target)} className={styles.chip} title={title}>
      {content}
    </span>
  );
}

/** The lead alone, before a value elsewhere (the issue page's Details, menus). */
export function PropDotMark({ dot }: { dot: PropDot }) {
  return <Lead dot={dot} />;
}
