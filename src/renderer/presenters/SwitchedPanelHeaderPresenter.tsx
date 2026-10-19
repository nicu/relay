import {
  HeaderBar,
  HeaderItem,
  PanelTabs,
  ToolButton,
  type PanelTab,
} from '../primitives';
import {
  DetailHeaderLeaveButtons,
  LEAVE,
  TOOL,
  type DetailHeaderLeave,
  type DetailHeaderTool,
} from './InboxDetailHeaderPresenter';

/**
 * A switched side panel's header: its panes as pills (`■ Epic | ◐ PAY-776`),
 * then the shown pane's tools and, after a divider, Open in tab and Open in
 * browser.
 */
export function SwitchedPanelHeaderPresenter<V extends string>({
  label,
  panes,
  shown,
  onShow,
  tools,
  ...leave
}: DetailHeaderLeave & {
  /** The switch's accessible name. */
  label: string;
  panes: readonly PanelTab<V>[];
  shown: V;
  onShow: (pane: V) => void;
  tools: DetailHeaderTool[];
}) {
  return (
    <HeaderBar
      dense
      actions={
        <>
          {tools.map(({ priority = TOOL, ...tool }) => (
            <HeaderItem key={tool.label} priority={priority}>
              <ToolButton size="header" {...tool} />
            </HeaderItem>
          ))}
          <HeaderItem priority={LEAVE}>
            <DetailHeaderLeaveButtons {...leave} />
          </HeaderItem>
        </>
      }
      tabs={
        <PanelTabs
          label={label}
          inline
          tabs={panes}
          value={shown}
          onChange={onShow}
        />
      }
    />
  );
}
