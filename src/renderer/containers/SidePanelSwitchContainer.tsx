import type { ReactNode } from 'react';
import { useChatTabPane } from '../hooks/useChatTabPane';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useSwitchedPane } from '../hooks/useSwitchedPane';
import {
  ASSISTANT_PANE,
  SidePanelSwitchPresenter,
} from '../presenters/SidePanelSwitchPresenter';
import type { SegmentedOption } from '../primitives';
import { AssistantDockContainer } from './AssistantDockContainer';

/** The first side of an issue's panel: one pane. */
const DETAILS = 'details';

/**
 * A right panel with one switch (docs/ui-structure.md › Switched side
 * panels): an epic page's `Epic · PAY-776`, a project page's `Project ·
 * PAY-776` (their `panes`); one pane (an issue's page, Inbox's item, My
 * work's issue, the Rules page's editor) still draws its switch (`Details`),
 * so the panel's content never moves as the chat's tab comes and goes.
 * While the chat is
 * the side panel's tab, the switch ends with `✦ Assistant` (one pane too),
 * and that pane is the window's chat with the switch over its head;
 * docked, the chat sits under the panel instead (`WindowFrameLayout`).
 *
 * Which pane shows lasts until `reset` changes, then `preferred` (as
 * `useSwitchedPane`). Handles `panel.showPage` / `panel.showIssue` (⌥⌘1,
 * ⌥⌘2) while its panes offer both.
 */
export function SidePanelSwitchContainer({
  firstLabel = 'Details',
  panes: given,
  preferred,
  reset = null,
  details,
}: {
  firstLabel?: 'Details' | 'Issue' | 'Rule' | 'Recipe';
  /** The panes; none: one pane, `firstLabel`. */
  panes?: readonly SegmentedOption<string>[];
  preferred?: string;
  reset?: unknown;
  /** The shown pane, given the switch to put in its header. */
  details: (sideSwitch: ReactNode, pane: string) => ReactNode;
}) {
  const panes = given ?? [{ value: DETAILS, label: firstLabel }];
  const [pane, setPane] = useSwitchedPane(
    panes.map((p) => p.value),
    { preferred, reset },
  );
  const chatTab = useChatTabPane();
  const paged = ['page', 'issue'].every((id) =>
    panes.some((p) => p.value === id),
  );
  // A pane of the panel's own: the chat gives way to it.
  const showPane = (next: string) => {
    if (chatTab.shown) chatTab.hide();
    setPane(next);
  };
  // Only while there's a choice, so ⌘K doesn't offer a no-op.
  useCommandHandler('panel.showPage', () => showPane('page'), paged);
  useCommandHandler('panel.showIssue', () => showPane('issue'), paged);

  // Drawn even with one pane, so nothing moves as the chat's tab comes and
  // goes.
  const sideSwitch = (
    <SidePanelSwitchPresenter
      panes={panes}
      assistant={chatTab.offered}
      shown={chatTab.shown ? ASSISTANT_PANE : pane}
      onShow={(next) => {
        if (next === ASSISTANT_PANE) chatTab.show();
        else if (paged) {
          void runCommand(
            next === 'page' ? 'panel.showPage' : 'panel.showIssue',
            undefined,
          );
        } else showPane(next);
      }}
    />
  );
  if (chatTab.shown) {
    return <AssistantDockContainer place="tab" sideSwitch={sideSwitch} />;
  }
  return details(sideSwitch, pane);
}
