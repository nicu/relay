import type { ReactNode } from 'react';
import { Button, Composer } from '../primitives';

interface ConversationComposerPresenterProps {
  /** The editor (a `RichTextEditor`, composer variant). */
  editor: ReactNode;
  /** The Ask button's shortcut label (`⌘↵`). */
  shortcut?: string;
  /** Nothing written yet: Ask is disabled. */
  empty: boolean;
  onAsk: () => void;
  /** A turn is queued or running: Stop beside Ask. */
  onStop?: () => void;
}

/** The box docked under a conversation: a follow-up in plain words. */
export function ConversationComposerPresenter({
  editor,
  shortcut,
  empty,
  onAsk,
  onStop,
}: ConversationComposerPresenterProps) {
  return (
    <Composer
      editor={editor}
      actions={
        onStop && (
          <Button size="xs" variant="flat" onClick={onStop}>
            Stop
          </Button>
        )
      }
      primary={
        <Button
          size="xs"
          variant="primary"
          shortcut={shortcut}
          disabled={empty}
          onClick={onAsk}
        >
          Ask
        </Button>
      }
    />
  );
}
