import type { ReactNode, Ref } from 'react';
import {
  FieldSection,
  FoldButton,
  GhostButton,
  SyncMark,
  Text,
  type IssueLinkActions,
  type SyncMarkView,
} from '../primitives';
import type { RichFieldRow } from '../view-models/issuePanel';
import type { FieldEditing } from './IssueDescriptionPresenter';
import { RichTextPresenter } from './RichTextPresenter';
import { TextEditPresenter } from './TextEditPresenter';
import styles from './IssueRichFieldPresenter.module.css';

export interface IssueRichFieldPresenterProps {
  /** "Testing instructions". */
  name: string;
  /** Markdown; '' when Jira has none. */
  text: string;
  /** Jira's ADF, when it was stored: drawn in place of the Markdown. */
  adf?: unknown;
  /** How it shows (`richFieldRow`). */
  row: RichFieldRow;
  /** The text shown under the heading. */
  expanded: boolean;
  onToggle: () => void;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  /** A change of the field not in Jira yet, or refused. */
  mark?: SyncMarkView;
  /** Set when it can be edited here: Edit (and Add when empty). */
  onEdit?: () => void;
  editing?: FieldEditing;
  /** The Assistant's suggestion waiting for it (`FieldSuggestionPresenter`). */
  suggestion?: ReactNode;
  /** A generation (`issue.generateField`) couldn't start: why. */
  error?: string;
  sectionRef?: Ref<HTMLElement>;
}

/**
 * A rich-text field under the description, quiet until it's wanted: its
 * name with the text's first words (`› Testing instructions  Open the
 * cart…`), the whole text when unfolded, or `+ Add Testing instructions`
 * when empty. Edit shows on hover or focus; a waiting
 * suggestion shows in place.
 */
export function IssueRichFieldPresenter({
  name,
  text,
  adf,
  row,
  expanded,
  onToggle,
  linkFor,
  onOpenUrl,
  mark,
  onEdit,
  editing,
  suggestion,
  error,
  sectionRef,
}: IssueRichFieldPresenterProps) {
  const heading =
    row.heading === 'add' && onEdit ? (
      <FoldButton testId="issue-field-add" icon="plus" onToggle={onEdit}>
        Add {name}
      </FoldButton>
    ) : row.heading !== 'fold' ? (
      <Text testId="issue-field-name" variant="detailFaint">
        {name}
      </Text>
    ) : (
      <FoldButton
        testId="issue-field-toggle"
        expanded={expanded}
        detail={row.detail}
        onToggle={onToggle}
      >
        {name}
      </FoldButton>
    );
  const body = (
    <>
      {error && (
        <Text testId="issue-field-error" variant="error">
          {error}
        </Text>
      )}
      {suggestion}
      {editing ? (
        <TextEditPresenter
          editor={editing.editor}
          saveShortcut={editing.saveShortcut}
          onSave={editing.onSave}
          onCancel={editing.onCancel}
        />
      ) : (
        row.showsText && (
          <RichTextPresenter
            testId="issue-field-body"
            adf={adf}
            text={text}
            linkFor={linkFor}
            onOpenUrl={onOpenUrl}
          />
        )
      )}
    </>
  );
  return (
    <FieldSection
      sectionRef={sectionRef}
      testId={{ id: 'issue-field', 'data-field': name }}
      label={name}
      active={!!editing || !!suggestion}
      heading={
        <>
          {heading}
          {mark && <SyncMark testId="issue-field-mark" {...mark} size="xs" />}
        </>
      }
      hover={
        row.canEdit && (
          <GhostButton
            testId="issue-field-edit"
            icon="pencil"
            label="Edit"
            title={`Edit ${name}`}
            iconOnly
            onClick={onEdit}
          />
        )
      }
    >
      {row.hasBody && body}
    </FieldSection>
  );
}

/** The rich-text fields, one quiet row each, under the description. */
export function IssueRichFieldsPresenter({
  children,
}: {
  children: ReactNode;
}) {
  return <div className={styles.fields}>{children}</div>;
}
