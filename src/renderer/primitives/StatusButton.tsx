import type { ReactNode } from 'react';
import styles from './StatusButton.module.css';

/**
 * The title bar's sync status: a lead (a dot, or an icon that may spin), a
 * label, and a count pill. Every label it can show shares one cell, so it is
 * as wide as the longest and never shifts what's beside it. A button when it
 * opens something; `tone` `strong` while offline, `fail` once Jira refused a
 * change.
 */
export function StatusButton({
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
            key={text}
            className={text === label ? undefined : styles.hidden}
            aria-hidden={text === label ? undefined : true}
          >
            {text}
          </span>
        ))}
      </span>
      {count !== undefined && count > 0 && (
        <span className={styles.count}>{count}</span>
      )}
    </>
  );
  return onClick ? (
    <button
      type="button"
      className={className}
      title={title}
      aria-expanded={pressed}
      onClick={onClick}
    >
      {content}
    </button>
  ) : (
    <span className={className} role="status" title={title}>
      {content}
    </span>
  );
}
