import type { ReactNode } from 'react';
import { Spinner, Text, ToolButton } from '../primitives';
import { IssueKeyPresenter, type IssueRefView } from './IssueKeyPresenter';
import styles from './IssuePreviewPresenter.module.css';

/**
 * An issue key's preview in a popover: its key as rows draw it (status and
 * type icons) and its timer's button, fixed at the top; under it, scrolling, its full title, its chips as its panel draws them (`chips`),
 * its description as its page draws it (`description`), and its latest
 * comment as its thread does (`latest`, with how many there are).
 */
export function IssuePreviewPresenter({
  issueKey,
  keyView,
  title,
  timer,
  chips,
  description,
  latest,
  comments,
  loading,
  readingDescription,
  onPointerIn,
  onPointerOut,
}: {
  issueKey: string;
  keyView: IssueRefView;
  title?: string;
  /** Its timer: Start, or Stop while one runs on it; none for an epic. */
  timer?: { running: boolean; onToggle: () => void };
  /** Status, assignee, priority, epic, Blocked by: the panel's chips. */
  chips?: ReactNode;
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
      <div className={styles.top}>
        <IssueKeyPresenter
          testId="issue-preview-key"
          issueKey={issueKey}
          {...keyView}
        />
        {timer && (
          <ToolButton
            testId="issue-preview-timer"
            icon={timer.running ? 'stop' : 'play'}
            label={timer.running ? 'Stop timer' : 'Start timer'}
            pressed={timer.running}
            onClick={timer.onToggle}
          />
        )}
      </div>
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
