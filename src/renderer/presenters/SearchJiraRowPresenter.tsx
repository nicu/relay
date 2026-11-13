import { AccentText, Icon, ListRow, Loader, Text } from '../primitives';
import styles from './SearchJiraRowPresenter.module.css';

/**
 * The Search page's last Issues row: Search Jira for "…", what it found
 * once it ran (or why it couldn't), and its dots while it runs.
 */
export function SearchJiraRowPresenter({
  label,
  detail,
  running,
  selected,
  focused,
}: {
  label: string;
  detail: string;
  running: boolean;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow testId="search-jira" selected={selected} focused={focused}>
      <Icon name="sync" size="sm" />
      <span className={styles.label}>
        <AccentText testId="search-jira-label" medium>
          {label}
        </AccentText>
      </span>
      {running ? (
        <Loader size="inline" label="Searching Jira" />
      ) : (
        <Text testId="search-jira-detail" variant="meta" truncate>
          {detail}
        </Text>
      )}
    </ListRow>
  );
}
