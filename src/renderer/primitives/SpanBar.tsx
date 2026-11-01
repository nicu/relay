import { testAttrs, type TestId } from './testId';
import styles from './SpanBar.module.css';

const percent = (fraction: number) =>
  `${Math.max(0, Math.min(1, fraction)) * 100}%`;

/**
 * When something ran within a whole (a tool call in its answer's time):
 * a thin track with the stretch filled, as a trace's span; `bad` when it
 * failed. At least a sliver, so an instant call still shows.
 */
export function SpanBar({
  testId,
  from,
  to,
  tone = 'sel',
  label,
}: {
  testId?: TestId;
  /** Along the whole, 0–1. */
  from: number;
  to: number;
  tone?: 'sel' | 'bad';
  /** Read out instead: `0.3s, from 1.2s`. */
  label: string;
}) {
  return (
    <span
      {...testAttrs(testId, 'span-bar')}
      className={styles.track}
      role="img"
      aria-label={label}
    >
      <span
        className={`${styles.fill} ${styles[tone]}`}
        style={{ left: percent(from), width: percent(to - from) }}
      />
    </span>
  );
}
