import type { ReactNode } from 'react';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './StatusButton.module.css';

/**
 * The title bar's sync status: a lead (a dot, or an icon that may spin), a
 * label, and a count pill. Every label it can show shares one cell, so it is
 * as wide as the longest and never shifts what's beside it. A button when it
 * opens something; `tone` `strong` while offline, `fail` once Jira refused a
 * change.
 */
export function StatusButton({
  testId,
  lead,
  spin,
  label,
  labels,
  count,
  tone = 'normal',
  pressed,
  title,
  onClick,
}: {
  testId?: TestId;
  lead: ReactNode;
  spin?: boolean;
  label: string;
  labels: readonly string[];
  count?: number;
  tone?: 'normal' | 'strong' | 'fail';
  /** Its popover is open. */
  pressed?: boolean;
  title?: string;
  onClick?: () => void;
}) {
  const target = testId ?? 'status-button';
  const className = [
    styles.status,
    tone !== 'normal' && styles[tone],
    pressed && styles.pressed,
    onClick && styles.pressable,
  ]
    .filter(Boolean)
    .join(' ');
  const content = (
    <>
      <span className={spin ? `${styles.lead} ${styles.spin}` : styles.lead}>
        {lead}
      </span>
      <span className={styles.labels}>
        {labels.map((text) => (
          <span
            {...testAttrs(
              text === label ? testPart(target, 'label') : undefined,
            )}
            key={text}
            className={text === label ? undefined : styles.hidden}
            aria-hidden={text === label ? undefined : true}
          >
            {text}
          </span>
        ))}
      </span>
      {count !== undefined && count > 0 && (
        <span
          {...testAttrs(testPart(target, 'count'))}
          className={styles.count}
        >
          {count}
        </span>
      )}
    </>
  );
  return onClick ? (
    <button
      {...testAttrs(target)}
      type="button"
      className={className}
      title={title}
      aria-expanded={pressed}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <span
      {...testAttrs(target)}
      className={className}
      role="status"
      title={title}
    >
      {content}
    </span>
  );
}
