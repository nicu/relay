import type { ReactNode } from 'react';
import { Skeleton, Text, type IssueLinkActions } from '../primitives';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './IssueDescriptionPresenter.module.css';

interface IssueDescriptionPresenterProps {
  /** `loading` before the first fetch; `unavailable` when it can't happen now. */
  state: 'loading' | 'unavailable' | 'ready';
  /** Why it's unavailable. */
  message?: string;
  /** Markdown; '' when the issue has none. */
  text: string;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  renderAttachment?: (name: string, block: boolean) => ReactNode;
}

/** "Description" and the issue's rendered Markdown, in full. */
export function IssueDescriptionPresenter({
  state,
  message,
  text,
  linkFor,
  onOpenUrl,
  renderAttachment,
}: IssueDescriptionPresenterProps) {
  return (
    <section className={styles.section}>
      <span className={styles.heading}>
        <Text variant="sideHeading">Description</Text>
      </span>
      {state === 'loading' ? (
        <div className={styles.skeleton}>
          <Skeleton width={0.9} />
          <Skeleton width={0.75} />
          <Skeleton width={0.5} />
        </div>
      ) : state === 'unavailable' ? (
        <Text variant="detailMuted">{message}</Text>
      ) : text ? (
        <MarkdownPresenter
          text={text}
          linkFor={linkFor}
          onOpenUrl={onOpenUrl}
          renderAttachment={renderAttachment}
        />
      ) : (
        <Text variant="detailMuted">No description.</Text>
      )}
    </section>
  );
}
