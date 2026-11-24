import type { ReactNode } from 'react';
import {
  HeaderBar,
  HeaderItem,
  Segmented,
  ToolButton,
  type SegmentedOption,
} from '../primitives';
import { DraftActionsPresenter } from './DraftActionsPresenter';
import type { DraftActions } from '../view-models/draftActions';
import { DECIDE, LEAVE, TOOL } from '../lib/headerPriority';
import type {
  DetailHeaderLeave,
  DetailHeaderTool,
} from '../view-models/inboxDetailHeader';
import { DetailHeaderLeaveButtons } from './InboxDetailHeaderPresenter';

/**
 * A switched side panel's header: its panes as a `Segmented` (`■ Epic |
 * ◐ PAY-776`, or the side panel's one switch that names them) alone on its
 * row; under it the toolbar row: the shown pane's tools (a draft's `🗑 [Publish] |` first) and, after a divider,
 * Open in tab and Open in browser.
 */
export function SwitchedPanelHeaderPresenter<V extends string>({
  sideSwitch,
  label,
  panes,
  shown,
  onShow,
  tools,
  draft,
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
  /** The shown issue is a draft: Discard and Publish first. */
  draft?: DraftActions;
}) {
  const actions = (
    <>
      {draft && (
        <HeaderItem priority={DECIDE}>
          <DraftActionsPresenter {...draft} />
        </HeaderItem>
      )}
      {tools.map(({ priority = TOOL, command, ...tool }) => (
        <HeaderItem key={tool.label} priority={priority}>
          <ToolButton
            testId={{
              id: 'switched-panel-header-tool',
              'data-tool': command ?? tool.label,
            }}
            size="header"
            {...tool}
          />
        </HeaderItem>
      ))}
      <HeaderItem priority={LEAVE}>
        <DetailHeaderLeaveButtons {...leave} />
      </HeaderItem>
    </>
  );
  // The switch on its own row, the tools on the toolbar row under it.
  return (
    <>
      <HeaderBar
        testId="switched-panel-header"
        dense
        tabs={
          sideSwitch ?? (
            <Segmented
              testId="switched-panel-header-panes"
              label={label}
              options={panes}
              value={shown}
              onChange={onShow}
            />
          )
        }
      />
      <HeaderBar
        testId="switched-panel-header-toolbar"
        toolbar
        actions={actions}
      />
    </>
  );
}
