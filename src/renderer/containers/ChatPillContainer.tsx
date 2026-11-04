import { activeTurnOf } from '../../shared/assistant';
import type { AssistantScope } from '../../shared/pages';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { useWindowChat } from '../hooks/useWindowChat';
import { ChatPill } from '../primitives';

/**
 * The minimised chat, in the title bar where the ✦ button was (also while
 * docked with the side panel hidden): its scope and title, a dot while an
 * answer is written, and ⌘J, which (as a click) brings it back where it was.
 */
export function ChatPillContainer({
  selection,
}: {
  selection: AssistantScope | null;
}) {
  const { shortcutFor } = usePlatform();
  const chat = useWindowChat(selection);
  const turns = useStore('assistant.turns');
  const id = chat.conversation?.id;
  const level = chat.trail.find((l) => l.current);
  return (
    <ChatPill
      testId="assistant-pill"
      scope={level?.hint ?? level?.label}
      title={(!chat.fresh && chat.conversation?.title) || 'New chat'}
      writing={!!id && !!activeTurnOf(turns, id)}
      shortcut={shortcutFor('assistant.toggleSidebar')}
      onClick={() => void runCommand('assistant.toggleSidebar', undefined)}
    />
  );
}
