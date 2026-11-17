import {
  AccentText,
  Icon,
  ListRow,
  Spinner,
  Text,
  type IconName,
} from '../primitives';
import styles from './SearchActionRowPresenter.module.css';

/**
 * A Search page row that does something rather than shows a result: Search
 * Jira for "…" (accented, what it found once it ran, the small quiet
 * spinner while it runs: the dots are the Assistant's), a recent search, Clear History.
 */
export function SearchActionRowPresenter({
  testId,
  icon,
  label,
  detail,
  accent = false,
  running = false,
  selected,
  focused,
}: {
  /** `search-jira`, `search-recent`, `search-clear-history`. */
  testId: string;
  icon: IconName;
  label: string;
  detail?: string;
  accent?: boolean;
  running?: boolean;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow testId={testId} selected={selected} focused={focused}>
      <Icon name={icon} size="sm" />
      <span className={styles.label}>
        {accent ? (
          <AccentText testId={`${testId}-label`} medium>
            {label}
          </AccentText>
        ) : (
          <Text testId={`${testId}-label`} truncate>
            {label}
          </Text>
        )}
      </span>
      {running ? (
        <Spinner testId={`${testId}-spinner`} label={label} quiet />
      ) : detail ? (
        <Text testId={`${testId}-detail`} variant="meta" truncate>
          {detail}
        </Text>
      ) : null}
    </ListRow>
  );
}
