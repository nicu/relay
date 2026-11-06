import { ListRow, StatePill, Text } from '../primitives';
import type { PluginViewRowView } from '../view-models/pluginView';
import styles from './PluginViewRowPresenter.module.css';

/**
 * A plain row of a plugin's view (one that isn't an issue the app holds):
 * the list's row, its title as an issue's, then what the plugin says of it
 * and its pill.
 */
export function PluginViewRowPresenter({
  row,
  selected,
  focused,
}: {
  row: PluginViewRowView;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow
      testId={{ id: 'plugin-view-row', 'data-row-id': row.id }}
      selected={selected}
      focused={focused}
    >
      <span className={styles.title}>
        <Text testId="plugin-view-row-title" variant="rowTitle" truncate>
          {row.title}
        </Text>
        {row.subtitle && (
          <Text testId="plugin-view-row-subtitle" variant="count" truncate>
            {row.subtitle}
          </Text>
        )}
      </span>
      {row.badge && (
        <span className={styles.pill}>
          <StatePill
            testId={{ id: 'plugin-badge', 'data-command': row.badge.command }}
            tone={row.badge.tone}
          >
            {row.badge.text}
          </StatePill>
        </span>
      )}
    </ListRow>
  );
}
