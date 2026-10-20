import type { ReactNode } from 'react';
import {
  GhostButton,
  Skeleton,
  SyncMark,
  Text,
  type IssueLinkActions,
  type SyncMarkView,
} from '../primitives';
import type { RenderAttachment } from './MarkdownPresenter';
import { RichTextPresenter } from './RichTextPresenter';
import { TextEditPresenter } from './TextEditPresenter';
import styles from './IssueDescriptionPresenter.module.css';

export interface IssueDescriptionPresenterProps {
  /** `loading` before the first fetch; `unavailable` when it can't happen now. */
  state: 'loading' | 'unavailable' | 'ready';
  /** Why it's unavailable. */
  message?: string;
  /**
   * What the heading says: "Description" by default; the field tabs
   * (`Description · Testing instructions`) when the issue has rich-text fields.
   */
  heading?: ReactNode;
  /** Markdown; '' when the issue has none. */
  text: string;
  /** Said when the text is empty: "No description." by default. */
  emptyText?: string;
  /** Jira's ADF, when it was stored: drawn in place of the Markdown. */
  adf?: unknown;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  renderAttachment?: RenderAttachment;
  /** Set when it can be edited here: an Edit button by the heading. */
  onEdit?: () => void;
  /** A description change not in Jira yet, or refused. */
  mark?: SyncMarkView;
  /** Being edited: the editor (a `RichTextEditor`), and Save / Cancel. */
  editing?: {
    editor: ReactNode;
    saveShortcut?: string;
    onSave: () => void;
    onCancel: () => void;
  };
}

/** "Description" (or a rich-text field) and its rich text, in full. */
export function IssueDescriptionPresenter({
  state,
  message,
  heading,
  text,
  emptyText = 'No description.',
  adf,
  linkFor,
  onOpenUrl,
  renderAttachment,
  onEdit,
  mark,
  editing,
}: IssueDescriptionPresenterProps) {
  return (
    <section className={styles.section}>
      <span className={styles.heading}>
        {heading ?? <Text variant="sideHeading">Description</Text>}
        {mark && <SyncMark {...mark} size="xs" />}
        {onEdit && !editing && (
          <span className={styles.edit}>
            <GhostButton label="Edit" onClick={onEdit} />
          </span>
        )}
      </span>
      {editing ? (
        <TextEditPresenter
          editor={editing.editor}
          saveShortcut={editing.saveShortcut}
          onSave={editing.onSave}
          onCancel={editing.onCancel}
        />
      ) : state === 'loading' ? (
        <div className={styles.skeleton}>
          <Skeleton width={0.9} />
          <Skeleton width={0.75} />
          <Skeleton width={0.5} />
        </div>
      ) : state === 'unavailable' ? (
        <Text variant="detailMuted">{message}</Text>
      ) : text ? (
        <RichTextPresenter
          adf={adf}
          text={text}
          linkFor={linkFor}
          onOpenUrl={onOpenUrl}
          renderAttachment={renderAttachment}
        />
      ) : (
        <Text variant="detailMuted">{emptyText}</Text>
      )}
    </section>
  );
}
