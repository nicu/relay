import type { Ref } from 'react';
import {
  FoldButton,
  Skeleton,
  Text,
  type IssueLinkActions,
} from '../primitives';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './IssueDescriptionPresenter.module.css';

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

interface IssueDescriptionPresenterProps extends IssueDescriptionView {
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
}

/** "Description" and the issue's rendered Markdown, clamped with "Show more". */
export function IssueDescriptionPresenter({
  state,
  message,
  text,
  collapsed,
  collapsible,
  onToggle,
  contentRef,
  linkFor,
  onOpenUrl,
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
        <>
          <MarkdownPresenter
            text={text}
            linkFor={linkFor}
            onOpenUrl={onOpenUrl}
            clamped={collapsed && collapsible}
            contentRef={contentRef}
          />
          {collapsible && (
            <FoldButton expanded={!collapsed} onToggle={onToggle}>
              {collapsed ? 'Show more' : 'Show less'}
            </FoldButton>
          )}
        </>
      ) : (
        <Text variant="detailMuted">No description.</Text>
      )}
    </section>
  );
}
