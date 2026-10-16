import type { Ref } from 'react';
import { Button, Composer } from '../primitives';

interface IssueComposerPresenterProps {
  /** "Reply to Ana…", "Comment on ONE-2318…". */
  placeholder: string;
  /**
   * Secondary buttons: "Change status…", "Snooze…", "Log time…"; one that
   * can't run yet is disabled, with why as its tooltip.
   */
  actions: { label: string; disabledReason?: string }[];
  /** The Comment button's shortcut label (`⌘↵`). */
  shortcut?: string;
  /** Set while commenting isn't possible: everything disabled, with this tooltip. */
  disabledReason?: string;
  /** The text being written. */
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLTextAreaElement>;
  onComment?: () => void;
  onAction?: (label: string) => void;
}

/** The comment box docked under the issue panel. */
export function IssueComposerPresenter({
  placeholder,
  actions,
  shortcut,
  disabledReason,
  value,
  onChange,
  inputRef,
  onComment,
  onAction,
}: IssueComposerPresenterProps) {
  const disabled = !!disabledReason;
  const empty = value.trim() === '';
  return (
    <Composer
      label="Comment"
      placeholder={placeholder}
      disabled={disabled}
      title={disabledReason}
      value={value}
      onChange={onChange}
      onSubmit={empty ? undefined : onComment}
      inputRef={inputRef}
      actions={actions.map(({ label, disabledReason: why }) => (
        <Button
          key={label}
          size="xs"
          variant="flat"
          disabled={disabled || !!why}
          title={disabledReason ?? why}
          onClick={() => onAction?.(label)}
        >
          {label}
        </Button>
      ))}
      primary={
        <Button
          size="xs"
          variant="primary"
          shortcut={shortcut}
          disabled={disabled || empty}
          title={disabledReason}
          onClick={onComment}
        >
          Comment
        </Button>
      }
    />
  );
}
