import type { ReactNode } from 'react';
import {
  HeaderBar,
  HeaderItem,
  Segmented,
  ToolButton,
  type SegmentedOption,
} from '../primitives';
import {
  DetailHeaderLeaveButtons,
  LEAVE,
  TOOL,
  type DetailHeaderLeave,
  type DetailHeaderTool,
} from './InboxDetailHeaderPresenter';

/**
 * A switched side panel's header: its panes as a `Segmented` (`■ Epic | ◐ PAY-776`),
 * or the side panel's one switch that names them, then the shown pane's
 * tools and, after a divider, Open in tab and Open in browser.
 */
export function SwitchedPanelHeaderPresenter<V extends string>({
  sideSwitch,
  label,
  panes,
  shown,
  onShow,
  tools,
  ...leave
}: DetailHeaderLeave & {
  /** The side panel's switch (`Epic · PAY-776 · ✦ Assistant`), instead of its own. */
  sideSwitch?: ReactNode;
  /** The switch's accessible name. */
  label: string;
  panes: readonly SegmentedOption<V>[];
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
        sideSwitch ?? (
          <Segmented
            label={label}
            options={panes}
            value={shown}
            onChange={onShow}
          />
        )
      }
    />
  );
}
