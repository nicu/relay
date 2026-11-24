import type { KeyboardEvent } from 'react';
import {
  InlineInputArea,
  InlineInputText,
  SyncMark,
  Text,
  type SyncMarkView,
} from '../primitives';
import styles from './IssueTitlePresenter.module.css';

/**
 * An issue's title over its panel or page, wrapped onto as many lines as it
 * takes. Editable, it is text until clicked; then a field that grows with
 * it: Enter or leaving it saves, Esc puts it back.
 */
export function IssueTitlePresenter({
  text,
  page,
  editable,
  editing,
  mark,
  onEdit,
  onChange,
  onCommit,
  onCancel,
}: {
  text: string;
  page?: boolean;
  editable?: boolean;
  /** The input shows (clicked, or `issues.rename`). */
  editing?: boolean;
  /** A title change not in Jira yet, or refused. */
  mark?: SyncMarkView;
  onEdit?: () => void;
  onChange?: (text: string) => void;
  onCommit?: () => void;
  onCancel?: () => void;
}) {
  if (!editable) {
    return (
      <Text
        testId="issue-title"
        variant={page ? 'page' : 'subtitle'}
        as={page ? 'h1' : 'h2'}
      >
        {text}
      </Text>
    );
  }
  const variant = page ? 'pageTitle' : 'title';
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel?.();
    }
  };
  return (
    <div className={styles.title}>
      {editing ? (
        <InlineInputArea
          testId="issue-title-input"
          label="Title"
          variant={variant}
          value={text}
          autoFocus
          onChange={(next) => onChange?.(next)}
          onKeyDown={onKeyDown}
          onBlur={onCommit}
        />
      ) : (
        <InlineInputText
          testId="issue-title"
          label="Title"
          variant={variant}
          value={text}
          onEdit={() => onEdit?.()}
        />
      )}
      {mark && <SyncMark testId="issue-title-mark" {...mark} />}
    </div>
  );
}
