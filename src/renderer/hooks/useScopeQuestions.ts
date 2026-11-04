import type { TrailLevel } from '../../shared/assistant-chat';
import { EPIC_QUESTIONS, PROJECT_QUESTIONS } from '../../shared/conversations';
import { runCommand } from './useCommands';
import { startNewChat } from './useNewChatScope';

/**
 * An epic's or a project's starters on the Assistant page, as its chat in
 * the side panel has them: asked as written in the chat shown, or starting
 * the new chat (scoped by what `#` picked) with it. None for other scopes.
 */
export function useScopeQuestions(
  level: TrailLevel | undefined,
  conversationId: string | undefined,
  onStarted: (conversationId: string) => void,
) {
  const questions =
    level?.kind === 'epic'
      ? EPIC_QUESTIONS
      : level?.kind === 'project'
        ? PROJECT_QUESTIONS
        : null;
  if (!questions) return null;
  const ask = (questionId: string) => {
    const text = questions.find((q) => q.id === questionId)?.name;
    if (!text) return;
    if (conversationId) {
      void runCommand('assistant.send', { conversationId, text });
      return;
    }
    void startNewChat({ text }).then((made) => made && onStarted(made));
  };
  return { starters: [...questions], onStarter: ask };
}
