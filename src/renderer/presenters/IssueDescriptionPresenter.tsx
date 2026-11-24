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
import type { ProseBlock, RenderAttachment } from '../view-models/prose';
import { ProsePresenter } from './ProsePresenter';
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
  /** The text as drawn (`richBlocks`). */
  blocks: ProseBlock[];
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
  /** A generation (`issues.generateField`) couldn't start: why. */
  error?: string;
  sectionRef?: Ref<HTMLElement>;
}

/** "Description" and the issue's rich text, in full. */
export function IssueDescriptionPresenter({
  state,
  message,
  text,
  blocks,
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
      <ProsePresenter
        testId="issue-description-body"
        blocks={blocks}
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
          {mark && <SyncMark testId="issue-description-mark" {...mark} />}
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
            title="Edit description"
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
