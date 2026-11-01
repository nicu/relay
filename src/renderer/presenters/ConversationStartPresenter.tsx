import type { ReactNode } from 'react';
import { StarterCard, StarterMark, Text } from '../primitives';
import styles from './ConversationStartPresenter.module.css';

/** A recipe to start a chat with: its name and what it does in a line. */
export interface StarterView {
  id: string;
  name: string;
  detail: string;
}

interface ConversationStartPresenterProps {
  /** `Ask about PAY-12`, `Ask about your Jira work`. */
  title: string;
  /** What the Assistant reads, and that nothing reaches Jira unasked. */
  detail?: string;
  /** The ask box, where the chat sits it under the title (the Assistant page). */
  box?: ReactNode;
  /** Recipes to start with, as cards two by two. */
  starters?: StarterView[];
  onStarter?: (id: string) => void;
}

/**
 * A chat with nothing asked yet, wherever it sits: ✦, its title and line,
 * the ask box when given, then the starter cards.
 */
export function ConversationStartPresenter({
  title,
  detail,
  box,
  starters = [],
  onStarter,
}: ConversationStartPresenterProps) {
  return (
    <div data-testid="conversation-start" className={styles.start}>
      <div className={styles.head} role="status">
        <StarterMark />
        <Text testId="conversation-start-title" variant="subtitle" as="h2">
          {title}
        </Text>
        {detail && (
          <Text testId="conversation-start-detail" variant="detailMuted">
            {detail}
          </Text>
        )}
      </div>
      {box}
      {starters.length > 0 && onStarter && (
        <div className={styles.starters} role="group" aria-label="Recipes">
          {starters.map((starter) => (
            <StarterCard
              testId={{
                id: 'conversation-starter',
                'data-recipe-id': starter.id,
              }}
              key={starter.id}
              title={starter.name}
              detail={starter.detail}
              onClick={() => onStarter(starter.id)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
