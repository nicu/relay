import type { ReactNode } from 'react';
import { Disclosure } from './Disclosure';
import { Icon, type IconName } from './Icon';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './FoldButton.module.css';

/**
 * A quiet full-width line that folds content away: `› 3 hidden changes`.
 * `detail` follows the words on one line, cut to fit (a folded text's
 * first words). With `icon` and no `expanded` it doesn't fold: the icon
 * leads instead of the chevron (`+ Add Testing instructions`).
 */
export function FoldButton({
  testId,
  expanded,
  icon,
  detail,
  onToggle,
  children,
}: {
  testId?: TestId;
  expanded?: boolean;
  icon?: IconName;
  detail?: ReactNode;
  onToggle: () => void;
  children: ReactNode;
}) {
  const target = testId ?? deriveTestId('button', children);
  return (
    <button
      {...testAttrs(target)}
      type="button"
      className={styles.fold}
      aria-expanded={expanded}
      onClick={onToggle}
    >
      {icon ? (
        <span className={styles.icon}>
          <Icon name={icon} size="disclosure" />
        </span>
      ) : (
        <Disclosure expanded={!!expanded} />
      )}
      <span className={detail ? styles.named : styles.label}>{children}</span>
      {detail && (
        <span
          {...testAttrs(testPart(target, 'detail'))}
          className={styles.detail}
        >
          {detail}
        </span>
      )}
    </button>
  );
}
