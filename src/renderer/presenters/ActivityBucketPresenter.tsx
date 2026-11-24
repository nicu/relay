import type { ReactNode } from 'react';
import { Divider, Text } from '../primitives';
import { MessagePresenter } from './MessagePresenter';
import styles from './ActivityBucketPresenter.module.css';

/**
 * What a picked dot holds (or the whole day): its heading and counts, over
 * its signals by issue (`list`, a tree that fills the rest and scrolls), or
 * "No activity here"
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
    <section
      data-testid="activity-bucket"
      className={styles.bucket}
      aria-label={heading}
    >
      <div className={styles.head}>
        <Text testId="activity-bucket-heading" variant="heading" as="h2">
          {heading}
        </Text>
        <Text testId="activity-bucket-count" variant="meta">
          {count}
        </Text>
      </div>
      {!list && (
        <MessagePresenter
          testId="activity-bucket-empty"
          title="No activity here"
          detail="What you did on your issues and in your linked repositories shows up here."
        />
      )}
      {list && <Divider />}
      {list && <div className={styles.list}>{list}</div>}
    </section>
  );
}
