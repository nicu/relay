import type { ReactNode } from 'react';
import { Text } from './Text';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './ThreadEntryFrame.module.css';

/**
 * The inside of a thread entry (a comment, a change, a message with the
 * Assistant): its avatar or mark, then `who what … time` on one line and
 * what it says under it.
 */
export function ThreadEntryFrame({
  testId,
  lead,
  who,
  what,
  after,
  time,
  loose,
  children,
}: {
  testId?: TestId;
  /** An avatar, or a mark (the Assistant's). */
  lead: ReactNode;
  who: ReactNode;
  /** What they did: "commented", "ran Test instructions". */
  what: ReactNode;
  /** After `what` on its line (a change's size). */
  after?: ReactNode;
  /** At the line's end: the age, and anything before it (a sync mark). */
  time: ReactNode;
  /** More room between its parts (an answer with a draft and actions). */
  loose?: boolean;
  children?: ReactNode;
}) {
  const target = testId ?? 'thread-entry';
  return (
    <div {...testAttrs(target)} className={styles.entry}>
      <span className={styles.lead}>{lead}</span>
      <div
        className={[styles.body, loose && styles.loose]
          .filter(Boolean)
          .join(' ')}
      >
        <span className={styles.line}>
          <span className={styles.what}>
            <Text testId={testPart(target, 'who')} variant="body">
              {who}
            </Text>{' '}
            <Text testId={testPart(target, 'what')} variant="detailMuted">
              {what}
            </Text>
            {after && <> {after}</>}
          </span>
          <span
            {...testAttrs(testPart(target, 'time'))}
            className={styles.time}
          >
            {time}
          </span>
        </span>
        {children}
      </div>
    </div>
  );
}
