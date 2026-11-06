import { ToolButton } from '../primitives';

/** ✦ in a side panel: the window's chat about what the panel shows. */
export interface AskAssistant {
  onClick: () => void;
  /** Shown in its tooltip. */
  shortcut?: string;
  /** The floating chat shows a new chat about this. */
  pressed?: boolean;
}

/**
 * ✦ Ask the Assistant, the leftmost button of every side panel's toolbar
 * (`HeaderBar`'s `start`); the same button wherever it's drawn.
 */
export function AskAssistantPresenter({
  onClick,
  shortcut,
  pressed = false,
}: AskAssistant) {
  return (
    <ToolButton
      testId="panel-assistant"
      size="header"
      icon="sparkle"
      label="Ask the Assistant"
      shortcut={shortcut}
      pressed={pressed}
      onClick={onClick}
    />
  );
}
