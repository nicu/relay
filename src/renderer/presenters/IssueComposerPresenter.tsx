import type { ReactNode } from 'react';
import { Button, Composer, GhostButton } from '../primitives';

interface IssueComposerPresenterProps {
  /**
   * `comment`: the box at the end of the Comments tab. `reply`: the box a
   * comment opens under itself.
   */
  kind?: 'comment' | 'reply';
  /** The editor (a `RichTextEditor`, composer variant). */
  editor: ReactNode;
  /** The send button's shortcut label (`⌘↵`). */
  shortcut?: string;
  /** Set while commenting isn't possible: everything disabled, with this tooltip. */
  disabledReason?: string;
  /** Nothing written yet: the send button is disabled. */
  empty: boolean;
  onSend?: () => void;
  /** A reply's Cancel (Esc). */
  onCancel?: () => void;
  /** Cancel's key, as the platform draws it (`⎋`, `Esc`). */
  cancelShortcut?: string;
  /** The paperclip: picks files for the text. */
  onAttach?: () => void;
  attachShortcut?: string;
}

/** A comment box in an issue's thread: a new comment, or a reply to one. */
export function IssueComposerPresenter({
  kind = 'comment',
  editor,
  shortcut,
  disabledReason,
  empty,
  onSend,
  onCancel,
  cancelShortcut,
  onAttach,
  attachShortcut,
}: IssueComposerPresenterProps) {
  const disabled = !!disabledReason;
  const target = kind === 'reply' ? 'issue-reply' : 'issue-composer';
  return (
    <Composer
      testId={target}
      editor={editor}
      docked={false}
      disabled={disabled}
      title={disabledReason}
      actions={
        onAttach &&
        !disabled && (
          <GhostButton
            testId={`${target}-attach`}
            icon="paperclip"
            label="Add file to comment"
            iconOnly
            shortcut={attachShortcut}
            onClick={onAttach}
          />
        )
      }
      primary={
        <>
          {onCancel && (
            <Button
              testId={`${target}-cancel`}
              size="xs"
              variant="flat"
              shortcut={cancelShortcut}
              onClick={onCancel}
            >
              Cancel
            </Button>
          )}
          <Button
            testId={
              kind === 'reply' ? 'issue-reply-send' : 'issue-composer-comment'
            }
            size="xs"
            variant="primary"
            shortcut={shortcut}
            disabled={disabled || empty}
            title={disabledReason}
            onClick={onSend}
          >
            {kind === 'reply' ? 'Reply' : 'Comment'}
          </Button>
        </>
      }
    />
  );
}
