import { Button, Composer } from '../primitives';

interface IssueComposerPresenterProps {
  /** "Reply to Ana…", "Comment on ONE-2318…". */
  placeholder: string;
  /** Secondary buttons: "Change status…", "Snooze…", "Log time…". */
  actions: string[];
  /** The Comment button's shortcut label (`⌘↵`). */
  shortcut?: string;
  /** Set while commenting isn't possible: everything disabled, with this tooltip. */
  disabledReason?: string;
  onComment?: () => void;
  onAction?: (label: string) => void;
}

/** The comment box docked under the issue panel. */
export function IssueComposerPresenter({
  placeholder,
  actions,
  shortcut,
  disabledReason,
  onComment,
  onAction,
}: IssueComposerPresenterProps) {
  const disabled = !!disabledReason;
  return (
    <Composer
      label="Comment"
      placeholder={placeholder}
      disabled={disabled}
      title={disabledReason}
      actions={actions.map((label) => (
        <Button
          key={label}
          size="xs"
          variant="flat"
          disabled={disabled}
          title={disabledReason}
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
          disabled={disabled}
          title={disabledReason}
          onClick={onComment}
        >
          Comment
        </Button>
      }
    />
  );
}
