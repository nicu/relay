import type { ReactNode } from 'react';
import { Spinner, Text } from '../primitives';
import styles from './IssuePreviewPresenter.module.css';

/**
 * An issue key's preview in a popover: its side panel's toolbar, fixed at
 * the top (`header`: the key, status, timer, tools and the way out); under
 * it, scrolling, its full title, its chips as its panel draws them (`chips`),
 * an epic's progress as its page draws it (`progress`),
 * its description as its page draws it (`description`), and its latest
 * comment as its thread does (`latest`, with how many there are).
 */
export function IssuePreviewPresenter({
  header,
  title,
  chips,
  progress,
  description,
  latest,
  comments,
  loading,
  readingDescription,
  onPointerIn,
  onPointerOut,
}: {
  /** The side panel's toolbar: key, status, its buttons. */
  header: ReactNode;
  title?: string;
  /** Status, assignee, priority, epic, Blocked by: the panel's chips. */
  chips?: ReactNode;
  /** An epic's progress by status, as its page draws it. */
  progress?: ReactNode;
  /** The description drawn; a quiet line when there's none. */
  description?: ReactNode;
  /** The description is still being fetched: this, by a small spinner. */
  readingDescription?: string;
  /** The latest comment, as the thread draws it; none without comments. */
  latest?: ReactNode;
  /** `3 comments`, over the latest. */
  comments?: string;
  /** While the issue is read: this, by a small spinner, under the key instead of the rest. */
  loading?: string;
  onPointerIn: () => void;
  onPointerOut: () => void;
}) {
  return (
    <div
      data-testid="issue-preview"
      className={styles.preview}
      onMouseEnter={onPointerIn}
      onMouseLeave={onPointerOut}
    >
      {header}
      {loading ? (
        <div className={styles.loading}>
          <Spinner testId="issue-preview-loader" label={loading} quiet />
          <Text variant="detailMuted">{loading}</Text>
        </div>
      ) : (
        <div data-testid="issue-preview-body" className={styles.scroll}>
          <Text testId="issue-preview-title" variant="heading">
            {title}
          </Text>
          {chips}
          {progress}
          {readingDescription ? (
            <div className={styles.reading}>
              <Spinner
                testId="issue-preview-reading"
                label={readingDescription}
                quiet
              />
              <Text variant="detailMuted">{readingDescription}</Text>
            </div>
          ) : (
            description
          )}
          {latest && (
            <>
              <Text testId="issue-preview-comments" variant="sideHeading">
                {comments}
              </Text>
              <div className={styles.latest}>{latest}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
