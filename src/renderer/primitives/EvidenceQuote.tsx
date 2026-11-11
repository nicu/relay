import { testAttrs, type TestId } from './testId';
import styles from './EvidenceQuote.module.css';

/**
 * The words that justify something, in their context: the quoted run
 * marked as find marks a match. `missing`: the quote isn't in its text
 * (paraphrased or made up), so it's drawn struck through and faint.
 */
export function EvidenceQuote({
  testId,
  runs,
  missing = false,
}: {
  testId?: TestId;
  runs: readonly { text: string; hit: boolean }[];
  missing?: boolean;
}) {
  return (
    <blockquote
      {...testAttrs(testId ?? 'evidence-quote')}
      data-missing={missing || undefined}
      className={missing ? `${styles.quote} ${styles.missing}` : styles.quote}
    >
      {runs.map((run, index) =>
        run.hit ? (
          <mark key={index} className={styles.hit}>
            {run.text}
          </mark>
        ) : (
          run.text
        ),
      )}
    </blockquote>
  );
}
