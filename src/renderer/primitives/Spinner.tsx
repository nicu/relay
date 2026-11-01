import { testAttrs, type TestId } from './testId';
import styles from './Spinner.module.css';

/**
 * Work on its way. `quiet`: small, no track, in the faint ink (inside a
 * field or a row); else the page's large accent ring.
 */
export function Spinner({
  testId,
  label,
  quiet,
}: {
  testId?: TestId;
  label: string;
  quiet?: boolean;
}) {
  return (
    <span
      {...testAttrs(testId, 'spinner')}
      className={quiet ? `${styles.spinner} ${styles.quiet}` : styles.spinner}
      role="progressbar"
      aria-label={label}
    />
  );
}
