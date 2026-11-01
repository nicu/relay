import { testAttrs, type TestId } from './testId';
import styles from './StrengthMark.module.css';

/**
 * How much a timesheet draft rests on (reference/why-draft): three rising
 * bars, as many filled as its level (a weak one's in the faint ink), and
 * its word after them.
 */
export function StrengthMark({
  testId,
  level,
  label,
}: {
  testId?: TestId;
  level: 1 | 2 | 3;
  label: string;
}) {
  return (
    <span
      {...testAttrs(testId, 'strength-mark')}
      className={`${styles.mark} ${styles[`s${level}`]}`}
    >
      <span className={styles.bars} aria-hidden="true">
        <span />
        <span />
        <span />
      </span>
      {label}
    </span>
  );
}
