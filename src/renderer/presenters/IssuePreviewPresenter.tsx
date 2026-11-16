import type { ReactNode } from 'react';
import { Text } from '../primitives';
import { IssueKeyPresenter, type IssueRefView } from './IssueKeyPresenter';
import styles from './IssuePreviewPresenter.module.css';

/**
 * An issue key's preview in a popover: its key as rows draw it (status and
 * type icons), fixed at the top; under it, scrolling, its full title, its chips as its panel draws them (`chips`),
 * its description as its page draws it (`description`), and its latest
 * comment as its thread does (`latest`, with how many there are).
 */
export function IssuePreviewPresenter({
  issueKey,
  keyView,
  title,
  chips,
  description,
  latest,
  comments,
  onPointerIn,
  onPointerOut,
}: {
  issueKey: string;
  keyView: IssueRefView;
  title: string;
  /** Status, assignee, priority, epic, Blocked by: the panel's chips. */
  chips: ReactNode;
  /** The description drawn; a quiet line while it's read or when there's none. */
  description: ReactNode;
  /** The latest comment, as the thread draws it; none without comments. */
  latest?: ReactNode;
  /** `3 comments`, over the latest. */
  comments?: string;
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
      <IssueKeyPresenter
        testId="issue-preview-key"
        issueKey={issueKey}
        {...keyView}
      />
      <div data-testid="issue-preview-body" className={styles.scroll}>
        <Text testId="issue-preview-title" variant="heading">
          {title}
        </Text>
        {chips}
        {description}
        {latest && (
          <>
            <Text testId="issue-preview-comments" variant="sideHeading">
              {comments}
            </Text>
            <div className={styles.latest}>{latest}</div>
          </>
        )}
      </div>
    </div>
  );
}
