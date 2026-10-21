import type { ReactNode, Ref } from 'react';
import {
  FieldSection,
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

/** A text field edited in place: the editor, and Save / Cancel. */
export interface FieldEditing {
  /** A `RichTextEditor`. */
  editor: ReactNode;
  saveShortcut?: string;
  onSave: () => void;
  onCancel: () => void;
}

export interface IssueDescriptionPresenterProps {
  /** `loading` before the first fetch; `unavailable` when it can't happen now. */
  state: 'loading' | 'unavailable' | 'ready';
  /** Why it's unavailable. */
  message?: string;
  /** Markdown; '' when the issue has none. */
  text: string;
  /** Jira's ADF, when it was stored: drawn in place of the Markdown. */
  adf?: unknown;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  renderAttachment?: RenderAttachment;
  /** Set when it can be edited here: a pencil by the heading, on hover or focus. */
  onEdit?: () => void;
  /** A description change not in Jira yet, or refused. */
  mark?: SyncMarkView;
  /** Being edited: the editor (a `RichTextEditor`), and Save / Cancel. */
  editing?: FieldEditing;
  /** The Assistant's suggestion waiting for it (`FieldSuggestionPresenter`), over the text. */
  suggestion?: ReactNode;
  /** A generation (`issue.generateField`) couldn't start: why. */
  error?: string;
  sectionRef?: Ref<HTMLElement>;
}

/** "Description" and the issue's rich text, in full. */
export function IssueDescriptionPresenter({
  state,
  message,
  text,
  adf,
  linkFor,
  onOpenUrl,
  renderAttachment,
  onEdit,
  mark,
  editing,
  suggestion,
  error,
  sectionRef,
}: IssueDescriptionPresenterProps) {
  return (
    <FieldSection
      sectionRef={sectionRef}
      active={!!suggestion}
      heading={
        <>
          <Text variant="sideHeading">Description</Text>
          {mark && <SyncMark {...mark} size="xs" />}
        </>
      }
      // As the rich fields': the pencil shows on hover or focus.
      hover={
        onEdit &&
        !editing && (
          <GhostButton
            icon="pencil"
            label="Edit"
            title="Edit Description"
            iconOnly
            onClick={onEdit}
          />
        )
      }
    >
      {error && <Text variant="error">{error}</Text>}
      {suggestion}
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
        !suggestion && <Text variant="detailMuted">No description.</Text>
      )}
    </FieldSection>
  );
}
