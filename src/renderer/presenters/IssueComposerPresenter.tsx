import type { ComponentProps, ReactNode, Ref } from 'react';
import { Button, Composer, ResizeHandle } from '../primitives';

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
  resize,
  inputHeight,
  inputRef,
}: IssueComposerPresenterProps) {
  const disabled = !!disabledReason;
  return (
    <Composer
      editor={editor}
      disabled={disabled}
      title={disabledReason}
      resize={<ResizeHandle label="Resize comment box" {...resize} />}
      inputHeight={inputHeight}
      inputRef={inputRef}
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
