import type { ReactNode } from 'react';
import { Button, Composer, Text, type MenuPoint } from '../primitives';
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
  /** Chips at the start of the row (a new chat's scope). */
  chips?: ReactNode;
  /** What the box's keys do (`/ recipes · @ people · # issues`), after the chips. */
  hint?: string;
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
 * then its row (chips, the keys' hint, Ask and its ⌄ for where Ask sends:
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
  chips,
  hint,
  sendTo,
}: ConversationComposerPresenterProps) {
  return (
    <Composer
      testId="conversation-composer"
      editor={editor}
      docked={false}
      actions={
        <>
          {chips}
          {hint && (
            // Each key's hint is its own item: short of room the row wraps
            // whole hints, never cutting one.
            <span
              data-testid="conversation-composer-hint"
              className={styles.hint}
            >
              {hint.split(' · ').map((part, at) => (
                <Text key={part} variant="detailFaint">
                  {at > 0 ? `· ${part}` : part}
                </Text>
              ))}
            </span>
          )}
        </>
      }
      primary={
        onStop ? (
          <Button
            testId="conversation-composer-stop"
            size="xs"
            variant="default"
            lead="stop"
            shortcut="Esc"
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
}
