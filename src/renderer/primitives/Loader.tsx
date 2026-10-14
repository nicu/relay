import { useId } from 'react';
import styles from './Loader.module.css';

export type LoaderSize = 'page' | 'panel' | 'inline';

/**
 * The app's one loading mark (reference/loader): three rows that grow in
 * turn, the middle dot in accent, over a short label (`page`: the main area,
 * `panel`: the right panel; both fill their region and sit in its middle);
 * or three dots pulsing in turn in the text's colour beside a label
 * (`inline`: a tab, a row, a button). `detail` is a quieter second line, for
 * slow first-time fetches only. Show it through `useLoaderVisible`. A shown
 * label names the progressbar (read once); without one it is "Loading".
 */
export function Loader({
  size,
  label,
  detail,
}: {
  size: LoaderSize;
  label?: string;
  detail?: string;
}) {
  const labelId = useId();
  const rows = (
    <span
      className={`${styles.rows} ${styles[size]}`}
      role="progressbar"
      aria-label={label ? undefined : 'Loading'}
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
      <span className={styles.inlineWrap}>
        {rows}
        {label && <span id={labelId}>{label}</span>}
      </span>
    );
  }
  return (
    <div className={styles.fill}>
      <div className={styles.block}>
        {rows}
        {(label || detail) && (
          <span className={styles.words}>
            {label && (
              <span id={labelId} className={styles.label}>
                {label}
              </span>
            )}
            {detail && <span className={styles.detail}>{detail}</span>}
          </span>
        )}
      </div>
    </div>
  );
}
