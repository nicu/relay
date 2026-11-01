import { RULE_QUESTIONS } from '../../shared/conversations';
import { recipesPlaceOf } from '../view/assistantSidebarShape';
import { useAssistantRecipes } from './useAssistantRecipes';
import type { AssistantScope } from './useAssistantSide';
import { runCommand } from './useCommands';
import { useOpenInAgent } from './useOpenInAgent';
import type { SidebarChat } from './useSidebarChat';
import { useStore } from './useStore';

/**
 * What the side panel's empty chat starts with. Recipes: its starter cards,
 * and `/` for every one; each runs in the chat shown (a new chat starts with
 * it). A rule's starters are its questions, asked as written.
 */
export function useSidebarStarters(scope: AssistantScope, chat: SidebarChat) {
  const { issueKey, conversation, keepShown, ruleChat } = chat;
  const recipes = useAssistantRecipes({
    place: recipesPlaceOf(scope),
    issueKey,
    conversation,
    onStarted: keepShown,
    // A rule's first chat starts with the recipe, scoped to the rule.
    start: ruleChat
      ? (recipeId) =>
          void runCommand('assistant.startConversation', {
            scope: ruleChat,
            recipeId,
          }).then((made) => made && keepShown(made.conversationId))
      : undefined,
    subject: ruleChat ? () => ({ scope: ruleChat }) : undefined,
  });
  const sendTo = useStore('app.preferences')?.composerSendTo ?? 'assistant';
  const openInAgent = useOpenInAgent();

  const askRule = (questionId: string) => {
    const text = RULE_QUESTIONS.find((q) => q.id === questionId)?.name;
    if (!text || !ruleChat) return;
    if (sendTo !== 'assistant') {
      void openInAgent(
        {
          target: sendTo,
          scope: ruleChat,
          text,
          conversationId: conversation?.id,
        },
        conversation ? undefined : keepShown,
      );
      return;
    }
    if (conversation) {
      void runCommand('assistant.send', {
        conversationId: conversation.id,
        text,
      });
      return;
    }
    void runCommand('assistant.startConversation', {
      scope: ruleChat,
      text,
    }).then((made) => made && keepShown(made.conversationId));
  };

  return ruleChat
    ? { starters: [...RULE_QUESTIONS], onStarter: askRule }
    : { starters: recipes.starters, onStarter: recipes.run };
}
