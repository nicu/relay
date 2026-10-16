import type { KeyboardEvent, Ref } from 'react';
import { InlineInput, SyncMark, Text, type SyncMarkView } from '../primitives';
import styles from './IssueTitlePresenter.module.css';

/**
 * An issue's title over its panel or page. Editable, it is the title edited
 * in place: Enter or leaving it saves, Esc puts it back.
 */
export function IssueTitlePresenter({
  text,
  page,
  editable,
  mark,
  inputRef,
  onChange,
  onCommit,
  onCancel,
}: {
  text: string;
  page?: boolean;
  editable?: boolean;
  /** A title change not in Jira yet, or refused. */
  mark?: SyncMarkView;
  inputRef?: Ref<HTMLInputElement>;
  onChange?: (text: string) => void;
  onCommit?: () => void;
  onCancel?: () => void;
}) {
  if (!editable) {
    return (
      <Text variant={page ? 'page' : 'subtitle'} as={page ? 'h1' : 'h2'}>
        {text}
      </Text>
    );
  }
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.blur();
    } else if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel?.();
      event.currentTarget.blur();
    }
  };
  return (
    <div className={styles.title}>
      <InlineInput
        label="Title"
        variant={page ? 'pageTitle' : 'title'}
        value={text}
        inputRef={inputRef}
        onChange={(next) => onChange?.(next)}
        onKeyDown={onKeyDown}
        onBlur={onCommit}
      />
      {mark && <SyncMark {...mark} />}
    </div>
  );
}
