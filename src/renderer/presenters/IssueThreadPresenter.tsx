import type { ReactNode } from 'react';
import { FoldButton, Skeleton, Text } from '../primitives';
import styles from './IssueThreadPresenter.module.css';

interface IssueThreadPresenterProps {
  /** `loading` before the first fetch; `unavailable` when it can't happen now. */
  state: 'loading' | 'unavailable' | 'ready';
  /** Why it's unavailable. */
  message?: string;
  /** The entries (a `ThreadListContainer`); none when empty. */
  list?: ReactNode;
  /** Shown when there are none. */
  empty: string;
  /**
   * Older entries left out: a line that shows them, at the bottom (newest
   * first) or the top (`oldestFirst`).
   */
  earlier?: { label: string; onShow: () => void };
  oldestFirst?: boolean;
  /** A line above the entries (the Worklogs tab's total). */
  summary?: string;
  /**
   * The comment box, where a new comment lands: after the entries (oldest
   * first) or before them.
   */
  composer?: ReactNode;
}

/** A tab's list of comments or events, or why there's nothing to show. */
export function IssueThreadPresenter({
  state,
  message,
  list,
  empty,
  earlier,
  oldestFirst,
  summary,
  composer,
}: IssueThreadPresenterProps) {
  if (state === 'loading') {
    return (
      <div data-testid="issue-thread-loading" className={styles.skeleton}>
        <Skeleton width={0.8} />
        <Skeleton width={0.6} />
      </div>
    );
  }
  if (state === 'unavailable') {
    return (
      <Text testId="issue-thread-unavailable" variant="detailMuted">
        {message}
      </Text>
    );
  }
  const box = composer && <div className={styles.composer}>{composer}</div>;
  if (!list)
    return (
      <div data-testid="issue-thread" className={styles.thread}>
        <Text testId="issue-thread-empty" variant="detailMuted">
          {empty}
        </Text>
        {box}
      </div>
    );
  const fold = earlier && (
    <FoldButton
      testId="issue-thread-earlier"
      expanded={false}
      onToggle={earlier.onShow}
    >
      {earlier.label}
    </FoldButton>
  );
  return (
    <div data-testid="issue-thread" className={styles.thread}>
      {summary && (
        <span className={styles.summary}>
          <Text testId="issue-thread-summary" variant="detailMuted">
            {summary}
          </Text>
        </span>
      )}
      {!oldestFirst && box}
      {oldestFirst && fold}
      {list}
      {!oldestFirst && fold}
      {oldestFirst && box}
    </div>
  );
}
