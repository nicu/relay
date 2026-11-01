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
  let body: ReactNode;
  if (editing) {
    body = (
      <TextEditPresenter
        editor={editing.editor}
        saveShortcut={editing.saveShortcut}
        onSave={editing.onSave}
        onCancel={editing.onCancel}
      />
    );
  } else if (state === 'loading') {
    body = (
      <div data-testid="issue-description-loading" className={styles.skeleton}>
        <Skeleton width={0.9} />
        <Skeleton width={0.75} />
        <Skeleton width={0.5} />
      </div>
    );
  } else if (state === 'unavailable') {
    body = (
      <Text testId="issue-description-unavailable" variant="detailMuted">
        {message}
      </Text>
    );
  } else if (text) {
    body = (
      <RichTextPresenter
        testId="issue-description-body"
        adf={adf}
        text={text}
        linkFor={linkFor}
        onOpenUrl={onOpenUrl}
        renderAttachment={renderAttachment}
      />
    );
  } else {
    body = !suggestion && (
      <Text testId="issue-description-empty" variant="detailMuted">
        No description.
      </Text>
    );
  }
  return (
    <FieldSection
      testId="issue-description"
      sectionRef={sectionRef}
      active={!!suggestion}
      heading={
        <>
          <Text variant="sideHeading">Description</Text>
          {mark && (
            <SyncMark testId="issue-description-mark" {...mark} size="xs" />
          )}
        </>
      }
      // As the rich fields': the pencil shows on hover or focus.
      hover={
        onEdit &&
        !editing && (
          <GhostButton
            testId="issue-description-edit"
            icon="pencil"
            label="Edit"
            title="Edit Description"
            iconOnly
            onClick={onEdit}
          />
        )
      }
    >
      {error && (
        <Text testId="issue-description-error" variant="error">
          {error}
        </Text>
      )}
      {suggestion}
      {body}
    </FieldSection>
  );
}
