import type { ReactNode } from 'react';
import {
  HeaderBar,
  HeaderItem,
  Segmented,
  ToolButton,
  type SegmentedOption,
} from '../primitives';
import {
  AskAssistantPresenter,
  type AskAssistant,
} from './AskAssistantPresenter';
import {
  DraftActionsPresenter,
  type DraftActions,
} from './DraftActionsPresenter';
import {
  DECIDE,
  DetailHeaderLeaveButtons,
  LEAVE,
  TOOL,
  type DetailHeaderLeave,
  type DetailHeaderTool,
} from './InboxDetailHeaderPresenter';

/**
 * A switched side panel's header: its panes as a `Segmented` (`■ Epic |
 * ◐ PAY-776`, or the side panel's one switch that names them) alone on its
 * row; under it the toolbar row: ✦ Ask the Assistant, then the shown
 * pane's tools (a draft's `🗑 [Publish] |` first) and, after a divider,
 * Open in tab and Open in browser.
 */
export function SwitchedPanelHeaderPresenter<V extends string>({
  sideSwitch,
  assistant,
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
  /** ✦ Ask the Assistant, leftmost (on the toolbar row under a switch). */
  assistant?: AskAssistant;
  /** The switch's accessible name. */
  label: string;
  panes: readonly SegmentedOption<V>[];
  shown: V;
  onShow: (pane: V) => void;
  tools: DetailHeaderTool[];
  /** The shown issue is a draft: Discard and Publish first. */
  draft?: DraftActions;
}) {
  const start = assistant && <AskAssistantPresenter {...assistant} />;
  const actions = (
    <>
      {draft && (
        <HeaderItem priority={DECIDE}>
          <DraftActionsPresenter {...draft} />
        </HeaderItem>
      )}
      {tools.map(({ priority = TOOL, ...tool }) => (
        <HeaderItem key={tool.label} priority={priority}>
          <ToolButton
            testId={{
              id: 'switched-panel-header-tool',
              'data-tool': tool.label,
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
        start={start}
        actions={actions}
      />
    </>
  );
}
