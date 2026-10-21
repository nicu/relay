import type { ReactNode } from 'react';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useConversationTab } from '../hooks/useConversationCursor';
import {
  clearChosenChat,
  showSide,
  useAssistantSide,
  type AssistantScope,
} from '../hooks/useAssistantSide';
import { useSwitchedPane } from '../hooks/useSwitchedPane';
import {
  ASSISTANT_PANE,
  SidePanelSwitchPresenter,
} from '../presenters/SidePanelSwitchPresenter';
import type { SegmentedOption } from '../primitives';
import { AssistantSidebarContainer } from './AssistantSidebarContainer';

/** The first side of an issue's panel: one pane. */
const DETAILS = 'details';

/**
 * A right panel with one switch (docs/ui-structure.md › Switched side
 * panels): the first side's panes, then `✦ Assistant`. The issue page's
 * rail (`Details`), Inbox's item and My work's issue (`Issue`), an epic
 * page's panel (`Epic · PAY-776`, its `panes`). `details` draws the shown
 * pane with the switch first in its header (none while nothing is
 * selected); the Assistant side is the scope's chat.
 *
 * Which pane shows lasts until `reset` changes, then `preferred` (as
 * `useSwitchedPane`). Handles `assistant.toggleSidebar` (⌘J)
 * while mounted, and `panel.showPage` / `panel.showIssue` (⌥⌘1, ⌥⌘2)
 * while its panes offer both.
 */
export function SidePanelSwitchContainer({
  firstLabel = 'Details',
  panes: given,
  preferred,
  reset = null,
  scope,
  details,
}: {
  firstLabel?: 'Details' | 'Issue';
  /** The first side's panes; none: one pane, `firstLabel`. */
  panes?: readonly SegmentedOption<string>[];
  preferred?: string;
  reset?: unknown;
  /** What the Assistant is about; null: nothing selected. */
  scope: AssistantScope | null;
  /** The first side's shown pane, given the switch to put in its header. */
  details: (sideSwitch: ReactNode, pane: string) => ReactNode;
}) {
  const { side } = useAssistantSide();
  const panes = given ?? [{ value: DETAILS, label: firstLabel }];
  const [pane, setPane] = useSwitchedPane(
    panes.map((p) => p.value),
    { preferred, reset },
  );
  // `issue.openConversation` for the issue in scope shows the Assistant,
  // on the issue's newest chat (where `issue.runRecipe` runs).
  useConversationTab(scope?.key ?? '', () => {
    clearChosenChat(scope?.key);
    showSide('assistant');
  });
  useCommandHandler('assistant.toggleSidebar', () =>
    showSide(side === 'assistant' ? 'details' : 'assistant'),
  );
  const showPane = (next: string) => {
    setPane(next);
    showSide('details');
  };
  const paged = ['page', 'issue'].every((id) =>
    panes.some((p) => p.value === id),
  );
  // Only while there's a choice, so ⌘K doesn't offer a no-op.
  useCommandHandler('panel.showPage', () => showPane('page'), paged);
  useCommandHandler('panel.showIssue', () => showPane('issue'), paged);

  const sideSwitch = (
    <SidePanelSwitchPresenter
      panes={panes}
      shown={side === 'assistant' ? ASSISTANT_PANE : pane}
      onShow={(next) => {
        if (next === ASSISTANT_PANE) {
          if (side !== 'assistant')
            void runCommand('assistant.toggleSidebar', undefined);
        } else if (paged) {
          void runCommand(
            next === 'page' ? 'panel.showPage' : 'panel.showIssue',
            undefined,
          );
        } else {
          showPane(next);
        }
      }}
    />
  );
  // Nothing selected: nothing to ask about, so no switch either.
  if (!scope) return details(null, pane);
  return side === 'assistant' ? (
    <AssistantSidebarContainer scope={scope} sideSwitch={sideSwitch} />
  ) : (
    details(sideSwitch, pane)
  );
}
