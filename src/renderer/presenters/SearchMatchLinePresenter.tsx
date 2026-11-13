import { MarkedText, Text } from '../primitives';
import styles from './SearchMatchLinePresenter.module.css';

/** Under a found issue's row: where else it matched, the words marked. */
export function SearchMatchLinePresenter({
  label,
  runs,
}: {
  label: string;
  runs: readonly { text: string; hit?: boolean }[];
}) {
  return (
    <span data-testid="search-match" className={styles.line}>
      <Text testId="search-match-label" variant="meta">
        {label}
      </Text>
      <MarkedText testId="search-match-text" runs={runs} quiet />
    </span>
  );
}
