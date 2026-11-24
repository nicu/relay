import type { ReactNode } from 'react';
import { Button, Composer, Surface, type MenuPoint } from '../primitives';
import styles from './ConversationComposerPresenter.module.css';

interface ConversationComposerPresenterProps {
  /** The editor (a `RichTextEditor`, composer variant). */
  editor: ReactNode;
  /** The Ask button's shortcut label (`⌘↵`). */
  shortcut?: string;
  /** Nothing written yet: Ask is disabled. */
  empty: boolean;
  onAsk: () => void;
  /** A turn is queued or running: `Stop · Esc` in place of Ask. */
  onStop?: () => void;
  /** Stop's key, as the platform draws it (`⎋`, `Esc`). */
  stopShortcut?: string;
  /** Chips at the start of the row (`/`, a new chat's scope). */
  chips?: ReactNode;
  /** Over the box, on a darker band it sits in: a new chat's context. */
  context?: ReactNode;
  /**
   * Where Ask sends: its `label` (`Ask`, `Ask Claude Code`), `outside` when
   * that's an outside AI app; its ⌄ picks another.
   */
  sendTo: {
    label: string;
    outside: boolean;
    menuOpen: boolean;
    onMenu: (at: MenuPoint) => void;
  };
}

/**
 * The Assistant's ask box, the same wherever the chat sits: the editor,
 * then its row (chips, `/` first, then Ask and its ⌄ for where Ask sends:
 * the Assistant or an outside AI app). While the Assistant writes,
 * its Ask button is `Stop · Esc` (reference/assistant-current §2). Where
 * it sits (a dock line, padding) is its layout's.
 */
export function ConversationComposerPresenter({
  editor,
  shortcut,
  empty,
  onAsk,
  onStop,
  stopShortcut,
  chips,
  context,
  sendTo,
}: ConversationComposerPresenterProps) {
  const box = (
    <Composer
      testId="conversation-composer"
      editor={editor}
      docked={false}
      actions={chips}
      primary={
        onStop ? (
          <Button
            testId="conversation-composer-stop"
            size="xs"
            variant="default"
            lead="stop"
            shortcut={stopShortcut}
            onClick={onStop}
          >
            Stop
          </Button>
        ) : (
          <Button
            testId="conversation-composer-ask"
            size="xs"
            variant="primary"
            lead={sendTo.outside ? 'arrow-up-right' : undefined}
            shortcut={shortcut}
            disabled={empty}
            onClick={onAsk}
            menu={{
              testId: 'conversation-composer-send-to',
              label: 'Send to',
              expanded: sendTo.menuOpen,
              onMenu: sendTo.onMenu,
            }}
          >
            {sendTo.label}
          </Button>
        )
      }
    />
  );
  if (!context) return box;
  return (
    <Surface
      testId="conversation-composer-context"
      tone="band"
      rounded
      className={styles.withContext}
    >
      <div className={styles.context}>{context}</div>
      {box}
    </Surface>
  );
}
