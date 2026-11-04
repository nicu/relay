import { testAttrs, type TestId } from './testId';
import styles from './Quote.module.css';

/**
 * A quote kept word for word (a statement, a passage, a line of code), its
 * matched words marked on the accent's soft tint. Plain text only: what Jira
 * and code say is never markup. `quiet`: in the muted ink (the rest of a
 * passage around its statement); `mono`: a line of code.
 */
export function QuoteText({
  testId,
  runs,
  quiet,
  mono,
}: {
  testId?: TestId;
  runs: readonly { text: string; hit: boolean }[];
  quiet?: boolean;
  mono?: boolean;
}) {
  const className = [styles.quote, quiet && styles.quiet, mono && styles.mono]
    .filter(Boolean)
    .join(' ');
  return (
    <span {...testAttrs(testId ?? 'quote')} className={className}>
      {runs.map((run, index) =>
        run.hit ? (
          <mark key={index} className={styles.mark}>
            {run.text}
          </mark>
        ) : (
          <span key={index}>{run.text}</span>
        ),
      )}
    </span>
  );
}

/**
 * A citation's number (`[2]`), in the accent as the Assistant's citations
 * are: a button that opens what it cites when given `onOpen`.
 */
export function CiteMark({
  testId,
  n,
  label,
  onOpen,
}: {
  testId?: TestId;
  n: number;
  /** Its accessible name: what it cites. */
  label: string;
  onOpen?: () => void;
}) {
  const target = testId ?? { id: 'cite-mark', 'data-n': n };
  return onOpen ? (
    <button
      {...testAttrs(target)}
      type="button"
      className={`${styles.cite} ${styles.button}`}
      aria-label={`${n}: ${label}`}
      title={label}
      onClick={onOpen}
    >
      {n}
    </button>
  ) : (
    <span {...testAttrs(target)} className={styles.cite} title={label}>
      {n}
    </span>
  );
}
