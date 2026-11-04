import { pendingScope } from '../../shared/conversation-place';
import {
  EPIC_QUESTIONS,
  PROJECT_QUESTIONS,
  RULE_QUESTIONS,
  type ConversationScope,
} from '../../shared/conversations';
import { recipesPlaceOf } from '../../shared/recipes';
import { useAssistantRecipes } from './useAssistantRecipes';
import { runCommand } from './useCommands';
import { newChatSubject, startNewChat } from './useNewChatScope';
import { useOpenInAgent } from './useOpenInAgent';
import { useStore } from './useStore';
import type { WindowChat } from './useWindowChat';

/**
 * What the chat's empty state starts with. Recipes: its starter cards,
 * and `/` for every one; each runs in the chat shown (a new chat starts with
 * it). A project's first chat starts scoped to the project, a general new
 * chat to what `#` picked; a rule's and a project's starters are their
 * questions, asked as written.
 */
export function useChatStarters(chat: WindowChat) {
  const { scope, issueKey, conversation, keepShown, place } = chat;
  const scoped = conversation ? undefined : pendingScope(place);
  // A rule's or a project's chat starts from its own questions.
  const asked: ConversationScope | undefined =
    scope?.kind === 'rule'
      ? { kind: 'rule', id: scope.ruleId }
      : scope?.kind === 'project'
        ? { kind: 'project', key: scope.projectKey }
        : undefined;
  const questions = scope?.kind === 'rule' ? RULE_QUESTIONS : PROJECT_QUESTIONS;
  // An epic's chat is its own (an issue's); its questions start it there.
  const epicKey = place.epic && issueKey ? issueKey : undefined;
  const general = !scope && !conversation;
  const recipes = useAssistantRecipes({
    place: recipesPlaceOf(scope),
    issueKey,
    conversation,
    onStarted: keepShown,
    // A project's or a rule's first chat starts with the recipe, scoped to
    // it; a new general chat with what `#` picked.
    start: scoped
      ? (recipeId) =>
          void runCommand('assistant.startConversation', {
            scope: scoped,
            recipeId,
          }).then((made) => made && keepShown(made.conversationId))
      : general
        ? (recipeId) =>
            void startNewChat({ recipeId }).then(
              (made) => made && keepShown(made),
            )
        : undefined,
    subject: scoped
      ? () => ({ scope: scoped })
      : general
        ? newChatSubject
        : undefined,
  });
  const sendTo = useStore('app.preferences')?.composerSendTo ?? 'assistant';
  const openInAgent = useOpenInAgent();

  const askQuestion = (questionId: string) => {
    const text = questions.find((q) => q.id === questionId)?.name;
    if (!text || !asked) return;
    if (sendTo !== 'assistant') {
      void openInAgent(
        {
          target: sendTo,
          scope: asked,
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
      scope: asked,
      text,
    }).then((made) => made && keepShown(made.conversationId));
  };

  const askEpic = (questionId: string) => {
    const text = EPIC_QUESTIONS.find((q) => q.id === questionId)?.name;
    if (!text || !epicKey) return;
    if (conversation) {
      void runCommand('assistant.send', {
        conversationId: conversation.id,
        text,
      });
      return;
    }
    void runCommand('assistant.startConversation', {
      issueKey: epicKey,
      text,
    }).then((made) => made && keepShown(made.conversationId));
  };

  if (epicKey) return { starters: [...EPIC_QUESTIONS], onStarter: askEpic };
  const ownQuestions =
    !!asked && (!conversation || conversation.scope?.kind === asked.kind);
  return ownQuestions
    ? { starters: [...questions], onStarter: askQuestion }
    : { starters: recipes.starters, onStarter: recipes.run };
}
