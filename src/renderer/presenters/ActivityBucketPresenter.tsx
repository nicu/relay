import type { ReactNode } from 'react';
import { Text } from '../primitives';
import styles from './ActivityBucketPresenter.module.css';

/**
 * What a picked dot holds (or the whole day): its heading and counts, over
 * its signals by issue (`list`, a tree that fills the rest and scrolls), or
 * "Nothing here."
 */
export function ActivityBucketPresenter({
  heading,
  count,
  list,
}: {
  heading: string;
  /** `12 events · 3 commits`. */
  count: string;
  /** The signals by issue; none: nothing here. */
  list: ReactNode;
}) {
  return (
    <section className={styles.bucket} aria-label={heading}>
      <div className={styles.head}>
        <Text variant="heading" as="h2">
          {heading}
        </Text>
        <Text variant="meta">{count}</Text>
        {!list && <Text variant="meta">Nothing here.</Text>}
      </div>
      {list && <div className={styles.list}>{list}</div>}
    </section>
  );
}
