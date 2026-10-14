import {
  Divider,
  HeaderBar,
  PanelTabs,
  ToolButton,
  type PanelTab,
} from '../primitives';
import type { DetailHeaderTool } from './InboxDetailHeaderPresenter';
import styles from './InboxDetailHeaderPresenter.module.css';

/**
 * A switched side panel's header: its panes as pills (`■ Epic | ◐ PAY-776`),
 * then the shown pane's actions and, after a divider, Open in browser.
 */
export function SwitchedPanelHeaderPresenter<V extends string>({
  label,
  panes,
  shown,
  onShow,
  tools,
  onOpenInJira,
  openInJiraShortcut,
}: {
  /** The switch's accessible name. */
  label: string;
  panes: readonly PanelTab<V>[];
  shown: V;
  onShow: (pane: V) => void;
  tools: DetailHeaderTool[];
  onOpenInJira?: () => void;
  openInJiraShortcut?: string;
}) {
  return (
    <HeaderBar dense>
      <PanelTabs
        label={label}
        inline
        tabs={panes}
        value={shown}
        onChange={onShow}
      />
      <span className={styles.actions}>
        {tools.map((tool) => (
          <ToolButton key={tool.label} size="header" {...tool} />
        ))}
        {onOpenInJira && (
          <>
            <Divider vertical />
            <ToolButton
              icon="external"
              label="Open in browser"
              shortcut={openInJiraShortcut}
              onClick={onOpenInJira}
            />
          </>
        )}
      </span>
    </HeaderBar>
  );
}
