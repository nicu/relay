import { ListRow, Switch, Text } from '../primitives';
import styles from './McpToolRowPresenter.module.css';

/** Name · what it does · `write` / `local` · switch (Settings › Access › Choose tools…). */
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
    <ListRow
      testId={{ id: 'mcp-tool-row', 'data-tool': name }}
      selected={selected}
      focused={focused}
    >
      <Text testId="mcp-tool-row-name" variant="rowTitle">
        {name}
      </Text>
      <span className={styles.summary}>
        <Text testId="mcp-tool-row-summary" variant="detailMuted" truncate>
          {summary}
        </Text>
      </span>
      {mode && (
        <Text testId="mcp-tool-row-mode" variant="meta">
          {mode}
        </Text>
      )}
      <span onMouseDown={(event) => event.stopPropagation()}>
        <Switch
          testId="mcp-tool-row-switch"
          checked={on}
          label={`${name}: ${on ? 'on' : 'off'}`}
          onChange={onToggle}
        />
      </span>
    </ListRow>
  );
}
