import type { ReactNode } from 'react';
import {
  type ConversationPlace,
  conversationStarted,
  startDetail,
  startTitle,
} from '../../shared/conversation-place';
import { useStore } from '../hooks/useStore';
import { ConversationStartPresenter } from '../presenters/ConversationStartPresenter';
import type { StarterView } from '../view-models/conversationStart';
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
  heading,
  ...place
}: ConversationPlace & {
  /** The Assistant page's chat: the answers' prose a step larger. */
  page?: boolean;
  /** The ask box, in the start state (the Assistant page's empty chat). */
  box?: ReactNode;
  /** Skills to start with (`useAssistantSkills`), while nothing is asked. */
  starters?: StarterView[];
  onStarter?: (skillId: string) => void;
  /** The start state's heading in place of `Ask about …` (the window's chat: its trail says what). */
  heading?: string;
}) {
  const turns = useStore('assistant.turns');
  if (conversationStarted(turns, place)) {
    return <ConversationThreadContainer place={place} page={page} />;
  }
  return (
    <ConversationStartPresenter
      title={heading ?? startTitle(place)}
      detail={startDetail(place)}
      box={box}
      starters={starters}
      onStarter={onStarter}
    />
  );
}
