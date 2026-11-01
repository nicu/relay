import type { ReactNode } from 'react';
import {
  startDetail,
  startTitle,
  type ConversationPlace,
} from '../../shared/conversation-place';
import { useStore } from '../hooks/useStore';
import {
  ConversationStartPresenter,
  type StarterView,
} from '../presenters/ConversationStartPresenter';
import { conversationStarted } from '../view/conversationShape';
import { ConversationThreadContainer } from './ConversationThreadContainer';

/**
 * A conversation with the Assistant, drawn the same wherever it sits (the
 * side panel, the Assistant page): its turns as a thread
 * (`ConversationThreadContainer`). Before anything is asked
 * (`conversationStarted`), `ConversationStartPresenter`: what the chat is
 * about, the `box` where the caller puts it there, and the `starters`. A
 * repository question is `RepoQuestionContainer`; a proposed rule,
 * `RuleCardContainer`. The composer under it is
 * `ConversationComposerContainer`.
 */
export function ConversationContainer({
  page,
  box,
  starters,
  onStarter,
  ...place
}: ConversationPlace & {
  /** The Assistant page's chat: the answers' prose a step larger. */
  page?: boolean;
  /** The ask box, in the start state (the Assistant page's empty chat). */
  box?: ReactNode;
  /** Recipes to start with (`useAssistantRecipes`), while nothing is asked. */
  starters?: StarterView[];
  onStarter?: (recipeId: string) => void;
}) {
  const turns = useStore('assistant.turns');
  const hasRepos = (useStore('app.preferences')?.repositories.length ?? 0) > 0;
  if (conversationStarted(turns, place)) {
    return <ConversationThreadContainer place={place} page={page} />;
  }
  return (
    <ConversationStartPresenter
      title={startTitle(place)}
      detail={startDetail(place, hasRepos)}
      box={box}
      starters={starters}
      onStarter={onStarter}
    />
  );
}
