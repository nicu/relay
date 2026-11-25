import type { ReactNode } from 'react';
import { HeaderBar, HeaderItem, Text, ToolButton } from '../primitives';
import { DraftActionsPresenter } from './DraftActionsPresenter';
import type { DraftActions } from '../view-models/draftActions';
import { DECIDE, LEAVE, TOOL } from '../lib/headerPriority';
import type {
  DetailHeaderLeave,
  DetailHeaderTool,
} from '../view-models/inboxDetailHeader';
import { DetailHeaderLeaveButtons } from './InboxDetailHeaderPresenter';

/**
 * A page pane's header (an epic's rail, the Timesheet's, an error, a
 * search result): its title (`■ Epic`) on its own row; under it the
 * toolbar row: the pane's tools (a draft's `🗑 [Publish] |` first) and,
 * after a divider, Open in tab and Open in browser.
 */
export function PaneHeaderPresenter({
  label,
  lead,
  tools,
  draft,
  ...leave
}: DetailHeaderLeave & {
  label: string;
  /** Before the label: an icon or a mark (an epic's swatch). */
  lead?: ReactNode;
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
              id: 'pane-header-tool',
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
  return (
    <>
      <HeaderBar testId="pane-header" dense>
        {lead}
        <Text testId="pane-header-title" variant="windowTitle">
          {label}
        </Text>
      </HeaderBar>
      <HeaderBar testId="pane-header-toolbar" toolbar actions={actions} />
    </>
  );
}
