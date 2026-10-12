import type { ReactNode, Ref } from 'react';
import {
  FoldButton,
  Skeleton,
  Text,
  type IssueLinkActions,
} from '../primitives';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './IssueDetailsPresenter.module.css';

export interface IssueDescriptionView {
  /** `loading` before the first fetch; `unavailable` when it can't happen now. */
  state: 'loading' | 'unavailable' | 'ready';
  /** Why it's unavailable. */
  message?: string;
  /** Markdown; '' when the issue has none. */
  text: string;
  /** Cut to a few lines. */
  collapsed: boolean;
  /** Long enough to need "Show more". */
  collapsible: boolean;
  onToggle: () => void;
  /** The unclamped content, measured to decide `collapsible`. */
  contentRef: Ref<HTMLDivElement>;
}

interface IssueDetailsPresenterProps {
  description: IssueDescriptionView;
  /** The thread, oldest first, already drawn; null until fetched. */
  comments: ReactNode[] | null;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
}

/** The issue itself under "What happened": its description, then every comment. */
export function IssueDetailsPresenter({
  description,
  comments,
  linkFor,
  onOpenUrl,
}: IssueDetailsPresenterProps) {
  return (
    <>
      <section className={styles.section}>
        <span className={styles.heading}>
          <Text variant="sideHeading">Description</Text>
        </span>
        {description.state === 'loading' ? (
          <div className={styles.skeleton}>
            <Skeleton width={0.9} />
            <Skeleton width={0.75} />
            <Skeleton width={0.5} />
          </div>
        ) : description.state === 'unavailable' ? (
          <Text variant="detailMuted">{description.message}</Text>
        ) : description.text ? (
          <>
            <MarkdownPresenter
              text={description.text}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
              clamped={description.collapsed && description.collapsible}
              contentRef={description.contentRef}
            />
            {description.collapsible && (
              <FoldButton
                expanded={!description.collapsed}
                onToggle={description.onToggle}
              >
                {description.collapsed ? 'Show more' : 'Show less'}
              </FoldButton>
            )}
          </>
        ) : (
          <Text variant="detailMuted">No description.</Text>
        )}
      </section>
      {comments && (
        <section className={styles.section}>
          <span className={styles.heading}>
            <Text variant="sideHeading">
              {comments.length > 0
                ? `Comments (${comments.length})`
                : 'Comments'}
            </Text>
          </span>
          {comments.length > 0 ? (
            comments
          ) : (
            <Text variant="detailMuted">No comments yet.</Text>
          )}
        </section>
      )}
    </>
  );
}
