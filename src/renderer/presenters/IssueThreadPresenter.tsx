import type { ReactNode } from 'react';
import { FoldButton, Skeleton, Text } from '../primitives';
import styles from './IssueThreadPresenter.module.css';

interface IssueThreadPresenterProps {
  /** `loading` before the first fetch; `unavailable` when it can't happen now. */
  state: 'loading' | 'unavailable' | 'ready';
  /** Why it's unavailable. */
  message?: string;
  /** Newest first, already drawn (the New divider included). */
  entries: ReactNode[];
  /** Shown when there are none. */
  empty: string;
  /** Older entries left out: a line at the bottom that shows them. */
  earlier?: { label: string; onShow: () => void };
}

/** A tab's list of comments or events, or why there's nothing to show. */
export function IssueThreadPresenter({
  state,
  message,
  entries,
  empty,
  earlier,
}: IssueThreadPresenterProps) {
  if (state === 'loading') {
    return (
      <div className={styles.skeleton}>
        <Skeleton width={0.8} />
        <Skeleton width={0.6} />
      </div>
    );
  }
  if (state === 'unavailable') {
    return <Text variant="detailMuted">{message}</Text>;
  }
  if (entries.length === 0) return <Text variant="detailMuted">{empty}</Text>;
  return (
    <div className={styles.thread}>
      {entries}
      {earlier && (
        <FoldButton expanded={false} onToggle={earlier.onShow}>
          {earlier.label}
        </FoldButton>
      )}
    </div>
  );
}
