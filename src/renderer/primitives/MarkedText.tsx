import { testAttrs, type TestId } from './testId';
import styles from './MarkedText.module.css';

/**
 * One line of text with the words a search matched marked, as find in page
 * marks its matches (the Search page's rows and match lines). Cut with an
 * ellipsis at its width; `quiet` draws it in the muted tone (a second line).
 */
export function MarkedText({
  testId,
  runs,
  quiet = false,
}: {
  testId?: TestId;
  runs: readonly { text: string; hit?: boolean }[];
  quiet?: boolean;
}) {
  return (
    <span
      {...testAttrs(testId ?? 'marked-text')}
      className={quiet ? `${styles.text} ${styles.quiet}` : styles.text}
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
    </span>
  );
}
