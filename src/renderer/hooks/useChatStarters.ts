import { startingContext } from '../../shared/conversation-place';
import {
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
 * and the box's `/` for every one (`recipes`); each runs in the chat shown (a new chat starts with
 * it). A project's first chat starts scoped to the project, a general new
 * chat to what `#` picked; a rule's and a project's starters are their
 * questions, asked as written.
 */
export function useChatStarters(chat: WindowChat) {
  const { scope, issueKey, conversation, keepShown, place } = chat;
  // What a new chat starts about: its scope, or the issue its context tags.
  const starting = conversation ? {} : startingContext(place);
  const scoped = starting.scope;
  const tags = scoped ? undefined : starting.tags;
  const startWith = scoped ? { scope: scoped } : tags ? { tags } : undefined;
  // A rule's or a project's chat starts from its own questions.
  const asked: ConversationScope | undefined =
    scope?.kind === 'rule'
      ? { kind: 'rule', id: scope.ruleId }
      : scope?.kind === 'project'
        ? { kind: 'project', key: scope.projectKey }
        : undefined;
  const questions = scope?.kind === 'rule' ? RULE_QUESTIONS : PROJECT_QUESTIONS;
  const general = !scope && !conversation;
  const recipes = useAssistantRecipes({
    place: recipesPlaceOf(scope),
    issueKey,
    conversation,
    onStarted: keepShown,
    // A new chat starts with the recipe about its context (scoped to a
    // project or a rule, or tagging its issue); a general one with what
    // `#` picked.
    start: startWith
      ? (recipeId) =>
          void runCommand('assistant.startConversation', {
            ...startWith,
            recipeId,
          }).then((made) => made && keepShown(made.conversationId))
      : general
        ? (recipeId) =>
            void startNewChat({ recipeId }).then(
              (made) => made && keepShown(made),
            )
        : undefined,
    subject: startWith ? () => startWith : general ? newChatSubject : undefined,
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

  const ownQuestions =
    !!asked && (!conversation || conversation.scope?.kind === asked.kind);
  const starters = ownQuestions
    ? { starters: [...questions], onStarter: askQuestion }
    : { starters: recipes.starters, onStarter: recipes.run };
  // `/` in the box offers every recipe either way.
  return { ...starters, recipes: recipes.menu };
}
