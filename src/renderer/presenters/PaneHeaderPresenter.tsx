import type { ReactNode } from 'react';
import {
  Divider,
  HeaderBar,
  HeaderItem,
  Text,
  ToolButton,
} from '../primitives';
import { DraftActionsPresenter } from './DraftActionsPresenter';
import type { DraftActions } from '../view-models/draftActions';
import { DECIDE, LEAVE, TOOL } from '../lib/headerPriority';
import type {
  DetailHeaderLeave,
  DetailHeaderTool,
} from '../view-models/paneHeader';

/**
 * A page pane's header (an epic's rail, the Timesheet's, an error, a
 * search result): its title (`■ Epic`) on its own row; under it the
 * toolbar row: the pane's tools (a draft's `🗑 [Publish] |` first) and,
 * after a divider, Open in tab and Open in browser; none of them, no row.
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
        {/* The bar's title area is `pane-header-title`; its lead is an icon. */}
        <Text variant="windowTitle">{label}</Text>
      </HeaderBar>
      {/* Nothing to put on it: no empty row under the title. */}
      {(draft ||
        tools.length > 0 ||
        leave.onOpenInTab ||
        leave.onOpenInJira) && (
        <HeaderBar testId="pane-header-toolbar" toolbar actions={actions} />
      )}
    </>
  );
}

/** `| ↗ ⧉`: Open in tab, Open in browser, after a divider. */
export function DetailHeaderLeaveButtons({
  onOpenInTab,
  openInTabShortcut,
  onOpenInJira,
  openInJiraShortcut,
}: DetailHeaderLeave) {
  if (!onOpenInTab && !onOpenInJira) return null;
  return (
    <>
      <Divider vertical />
      {onOpenInTab && (
        <ToolButton
          size="header"
          testId="detail-header-open-in-tab"
          icon="arrow-up-right"
          label="Open in tab"
          shortcut={openInTabShortcut}
          onClick={onOpenInTab}
        />
      )}
      {onOpenInJira && (
        <ToolButton
          size="header"
          testId="detail-header-open-in-browser"
          icon="external"
          label="Open in browser"
          shortcut={openInJiraShortcut}
          onClick={onOpenInJira}
        />
      )}
    </>
  );
}
