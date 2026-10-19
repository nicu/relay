import type { ReactNode } from 'react';
import styles from './ChangeRow.module.css';

/**
 * One change in the list of changes not in Jira: its mark, the issue key,
 * what changed, and when. Hovered, the time gives way to its actions.
 */
export function ChangeRow({
  mark,
  issueKey,
  text,
  time,
  title,
  detail,
  actions,
  onOpen,
}: {
  mark: ReactNode;
  issueKey: string;
  text: string;
  time: string;
  /** The whole change, or why Jira refused it. */
  title?: string;
  /** A second line under it: why Jira refused it. */
  detail?: string;
  /** Text buttons shown on hover (Copy text, Discard). */
  actions: { label: string; onClick: () => void }[];
  /** Opens the issue. */
  onOpen: () => void;
}) {
  return (
    <div className={styles.row} title={title}>
      <button type="button" className={styles.open} onClick={onOpen}>
        <span className={styles.line}>
          {mark}
          <span className={styles.key}>{issueKey}</span>
          <span className={styles.text}>{text}</span>
          <span className={styles.time}>{time}</span>
        </span>
        {detail && <span className={styles.detail}>{detail}</span>}
      </button>
      <span className={styles.actions}>
        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            className={styles.action}
            onClick={action.onClick}
          >
            {action.label}
          </button>
        ))}
      </span>
    </div>
  );
}
