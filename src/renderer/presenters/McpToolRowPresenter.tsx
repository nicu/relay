import { ListRow, Switch, Text } from '../primitives';
import styles from './McpToolRowPresenter.module.css';

/** Name · what it does · `write` / `local` · switch (Settings › MCP tools). */
export function McpToolRowPresenter({
  name,
  summary,
  mode,
  on,
  onToggle,
  selected,
  focused,
}: {
  name: string;
  summary: string;
  /** Who gets it, when not every client: `write`, `local`. */
  mode?: string;
  on: boolean;
  onToggle: () => void;
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow selected={selected} focused={focused}>
      <Text variant="rowTitle">{name}</Text>
      <span className={styles.summary}>
        <Text variant="detailMuted" truncate>
          {summary}
        </Text>
      </span>
      {mode && <Text variant="meta">{mode}</Text>}
      <span onMouseDown={(event) => event.stopPropagation()}>
        <Switch
          checked={on}
          label={`${name}: ${on ? 'on' : 'off'}`}
          onChange={onToggle}
        />
      </span>
    </ListRow>
  );
}
