import { useId } from 'react';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Loader.module.css';

export type LoaderSize = 'page' | 'panel' | 'inline' | 'ring';

/**
 * The app's one loading mark (reference/loader): three rows that grow in
 * turn, the middle dot in accent, over a short label (`page`: the main area,
 * `panel`: the right panel; both fill their region and sit in its middle);
 * or three dots pulsing in turn in the text's colour beside a label
 * (`inline`: a tab, a row, a button); or, smallest, an accent arc running
 * round a faint ring (`ring`: a chat's state in a tab or a row). `detail` is a quieter second line, for
 * slow first-time fetches only. Show it through `useLoaderVisible`. A shown
 * label names the progressbar (read once); without one it is "Loading".
 */
export function Loader({
  testId,
  size,
  label,
  detail,
}: {
  testId?: TestId;
  size: LoaderSize;
  label?: string;
  detail?: string;
}) {
  const labelId = useId();
  const target = testId ?? 'loader';
  if (size === 'ring') {
    return (
      <span
        {...testAttrs(target)}
        className={styles.ring}
        role="progressbar"
        aria-label={label ?? 'Loading…'}
      />
    );
  }
  const rows = (
    <span
      className={`${styles.rows} ${styles[size]}`}
      role="progressbar"
      aria-label={label ? undefined : 'Loading…'}
      aria-labelledby={label ? labelId : undefined}
    >
      {[0, 1, 2].map((row) => (
        <span key={row} className={styles.row}>
          <span className={styles.dot} />
          <span className={styles.bar} />
        </span>
      ))}
    </span>
  );
  if (size === 'inline') {
    return (
      <span {...testAttrs(target)} className={styles.inlineWrap}>
        {rows}
        {label && (
          <span {...testAttrs(testPart(target, 'label'))} id={labelId}>
            {label}
          </span>
        )}
      </span>
    );
  }
  return (
    <div {...testAttrs(target)} className={styles.fill}>
      <div className={styles.block}>
        {rows}
        {(label || detail) && (
          <span className={styles.words}>
            {label && (
              <span
                {...testAttrs(testPart(target, 'label'))}
                id={labelId}
                className={styles.label}
              >
                {label}
              </span>
            )}
            {detail && (
              <span
                {...testAttrs(testPart(target, 'detail'))}
                className={styles.detail}
              >
                {detail}
              </span>
            )}
          </span>
        )}
      </div>
    </div>
  );
}
