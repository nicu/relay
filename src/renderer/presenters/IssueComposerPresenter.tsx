import type { ReactNode } from 'react';
import { Button, Composer } from '../primitives';

interface IssueComposerPresenterProps {
  /** The editor (a `RichTextEditor`, composer variant). */
  editor: ReactNode;
  /** Secondary buttons ("Snooze…"); one that can't run yet is disabled, with why. */
  actions: { label: string; disabledReason?: string }[];
  /** The Comment button's shortcut label (`⌘↵`). */
  shortcut?: string;
  /** Set while commenting isn't possible: everything disabled, with this tooltip. */
  disabledReason?: string;
  /** Nothing written yet: Comment is disabled. */
  empty: boolean;
  onComment?: () => void;
  onAction?: (label: string) => void;
}

/** The comment box docked under the issue panel. */
export function IssueComposerPresenter({
  editor,
  actions,
  shortcut,
  disabledReason,
  empty,
  onComment,
  onAction,
}: IssueComposerPresenterProps) {
  const disabled = !!disabledReason;
  return (
    <Composer
      editor={editor}
      disabled={disabled}
      title={disabledReason}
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
