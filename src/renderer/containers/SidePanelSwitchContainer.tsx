import { useEffect, useRef, type ReactNode } from 'react';
import { assistantSetUp } from '../../shared/assistant';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useConversationTab } from '../hooks/useConversationCursor';
import {
  clearChosenChat,
  scopeIssueOf,
  showSide,
  useAssistantSide,
  type AssistantScope,
} from '../hooks/useAssistantSide';
import { useStore } from '../hooks/useStore';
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
 * selected); the Assistant side is the scope's chat. The Rules page's
 * editor (`Rule`) is one too, its Assistant about the open rule. Until a model is set
 * up there is no Assistant side: the switch holds the first side's panes
 * only (none for one pane).
 *
 * Which pane shows lasts until `reset` changes, then `preferred` (as
 * `useSwitchedPane`); a new selection (`reset` set and changed) also leaves
 * the Assistant, so selecting another issue shows that issue. Handles `assistant.toggleSidebar` (⌘J)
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
  firstLabel?: 'Details' | 'Issue' | 'Rule';
  /** The first side's panes; none: one pane, `firstLabel`. */
  panes?: readonly SegmentedOption<string>[];
  preferred?: string;
  reset?: unknown;
  /** What the Assistant is about; null: nothing selected. */
  scope: AssistantScope | null;
  /** The first side's shown pane, given the switch to put in its header. */
  details: (sideSwitch: ReactNode, pane: string) => ReactNode;
}) {
  const assistantOn = assistantSetUp(useStore('app.preferences').assistant);
  const chosenSide = useAssistantSide().side;
  const side = assistantOn ? chosenSide : 'details';
  const panes = given ?? [{ value: DETAILS, label: firstLabel }];
  const [pane, setPane] = useSwitchedPane(
    panes.map((p) => p.value),
    { preferred, reset },
  );
  // Another issue selected: its own pane, not the Assistant.
  const lastReset = useRef(reset);
  useEffect(() => {
    if (lastReset.current === reset) return;
    lastReset.current = reset;
    if (reset !== null && reset !== undefined) showSide('details');
  }, [reset]);
  // `issue.openConversation` for the issue in scope shows the Assistant,
  // on the issue's newest chat (where `issue.runRecipe` runs).
  useConversationTab(assistantOn ? (scopeIssueOf(scope) ?? '') : '', () => {
    clearChosenChat(scope?.key);
    showSide('assistant');
  });
  useCommandHandler(
    'assistant.toggleSidebar',
    () => showSide(side === 'assistant' ? 'details' : 'assistant'),
    assistantOn,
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

  // One pane and no Assistant: nothing to switch between.
  const sideSwitch =
    assistantOn || panes.length > 1 ? (
      <SidePanelSwitchPresenter
        panes={panes}
        assistant={assistantOn}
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
    ) : null;
  // Nothing selected: nothing to ask about, so no switch either.
  if (!scope) return details(null, pane);
  return side === 'assistant' ? (
    <AssistantSidebarContainer scope={scope} sideSwitch={sideSwitch} />
  ) : (
    details(sideSwitch, pane)
  );
}
