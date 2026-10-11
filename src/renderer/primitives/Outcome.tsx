import type { ReactNode } from 'react';
import styles from './Outcome.module.css';

/**
 * One line of a rule's outcome ("Why it matched", "What it would do"): a
 * leading mark, the text, and a right-aligned end. `level` indents a group's
 * own rows.
 */
export function OutcomeRow({
  lead,
  end,
  level = 0,
  children,
}: {
  lead: ReactNode;
  end?: ReactNode;
  level?: number;
  children: ReactNode;
}) {
  return (
    <div
      className={level > 0 ? `${styles.row} ${styles.nested}` : styles.row}
      style={
        level > 0
          ? { paddingLeft: `calc(${level} * var(--trace-indent))` }
          : undefined
      }
    >
      <span className={styles.lead}>{lead}</span>
      <span className={styles.text}>{children}</span>
      {end && <span className={styles.end}>{end}</span>}
    </div>
  );
}

/** The strong first words of an outcome line ("Status moved to"). */
export function OutcomeLabel({ children }: { children: ReactNode }) {
  return <span className={styles.label}>{children}</span>;
}

/** Quieter text after the label ("“Came back to dev”"). */
export function OutcomeDetail({ children }: { children: ReactNode }) {
  return <span className={styles.detail}>{children}</span>;
}

/** The value the engine saw, in mono on an inset chip. */
export function SeenValue({ children }: { children: string }) {
  return (
    <span className={styles.seen} title={`Value seen: ${children}`}>
      {children}
    </span>
  );
}

/** An action's status: `muted` would run / asks first, `info` skipped, `ok` done, `bad` failed. */
export function OutcomeStatus({
  tone,
  children,
}: {
  tone: 'muted' | 'info' | 'ok' | 'bad';
  children: ReactNode;
}) {
  return <span className={`${styles.status} ${styles[tone]}`}>{children}</span>;
}

/** Pretty-printed JSON (or any preformatted text) in a scrolling block. */
export function CodeBlock({ children }: { children: string }) {
  return <pre className={styles.code}>{children}</pre>;
}
