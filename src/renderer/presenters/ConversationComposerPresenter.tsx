import type { ReactNode } from 'react';
import {
  Button,
  Composer,
  MenuButton,
  Text,
  type MenuPoint,
} from '../primitives';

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
   * Where Ask sends: `app` names an outside AI app ("Claude Code"), none
   * for Relay's Assistant; its ⌄ picks another.
   */
  sendTo: { app?: string; menuOpen: boolean; onMenu: (at: MenuPoint) => void };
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
      editor={editor}
      docked={false}
      actions={
        <>
          {chips}
          {hint && <Text variant="detailFaint">{hint}</Text>}
        </>
      }
      primary={
        onStop ? (
          <Button
            size="xs"
            variant="default"
            lead="stop"
            shortcut="Esc"
            onClick={onStop}
          >
            Stop
          </Button>
        ) : (
          <>
            <Button
              size="xs"
              variant="primary"
              lead={sendTo.app ? 'arrow-up-right' : undefined}
              shortcut={shortcut}
              disabled={empty}
              onClick={onAsk}
            >
              {sendTo.app ? `Ask ${sendTo.app}` : 'Ask'}
            </Button>
            <MenuButton
              icon="chevron-down"
              label="Send to"
              expanded={sendTo.menuOpen}
              onMenu={sendTo.onMenu}
            />
          </>
        )
      }
    />
  );
}
