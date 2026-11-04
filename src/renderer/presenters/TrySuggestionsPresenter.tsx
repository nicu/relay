import { PropChip, Text } from '../primitives';
import styles from './TrySuggestionsPresenter.module.css';

/** `Try  what changed in Checkout in 2.3.0  who owns Refunds …`: a click asks it. */
export function TrySuggestionsPresenter({
  suggestions,
  onTry,
}: {
  suggestions: readonly string[];
  onTry: (question: string) => void;
}) {
  if (suggestions.length === 0) return null;
  return (
    <div data-testid="ask-try" className={styles.try}>
      <Text testId="ask-try-label" variant="meta">
        Try
      </Text>
      {suggestions.map((question) => (
        <PropChip
          key={question}
          testId={{ id: 'ask-try-chip', 'data-question': question }}
          title={`Ask “${question}”`}
          onClick={() => onTry(question)}
        >
          {question}
        </PropChip>
      ))}
    </div>
  );
}
