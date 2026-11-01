import type { ComponentProps, ReactNode, Ref } from 'react';
import { Button, Composer, GhostButton, ResizeHandle } from '../primitives';

interface IssueComposerPresenterProps {
  /** The editor (a `RichTextEditor`, composer variant). */
  editor: ReactNode;
  /** The Comment button's shortcut label (`⌘↵`). */
  shortcut?: string;
  /** Set while commenting isn't possible: everything disabled, with this tooltip. */
  disabledReason?: string;
  /** Nothing written yet: Comment is disabled. */
  empty: boolean;
  onComment?: () => void;
  /** The paperclip: picks files for the text. */
  onAttach?: () => void;
  attachShortcut?: string;
  /** The drag edge on top: the editor's height once dragged. */
  resize: Omit<ComponentProps<typeof ResizeHandle>, 'label'>;
  inputHeight: number | null;
  inputRef: Ref<HTMLDivElement>;
}

/** The comment box docked under the issue panel. */
export function IssueComposerPresenter({
  editor,
  shortcut,
  disabledReason,
  empty,
  onComment,
  onAttach,
  attachShortcut,
  resize,
  inputHeight,
  inputRef,
}: IssueComposerPresenterProps) {
  const disabled = !!disabledReason;
  return (
    <Composer
      testId="issue-composer"
      editor={editor}
      disabled={disabled}
      title={disabledReason}
      resize={
        <ResizeHandle
          testId="issue-composer-resize"
          label="Resize comment box"
          {...resize}
        />
      }
      inputHeight={inputHeight}
      inputRef={inputRef}
      actions={
        onAttach &&
        !disabled && (
          <GhostButton
            testId="issue-composer-attach"
            icon="paperclip"
            label="Add file to comment"
            iconOnly
            shortcut={attachShortcut}
            onClick={onAttach}
          />
        )
      }
      primary={
        <Button
          testId="issue-composer-comment"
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
