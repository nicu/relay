import type { ReactNode } from 'react';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useSwitchedPane } from '../hooks/useSwitchedPane';
import { SidePanelSwitchPresenter } from '../presenters/SidePanelSwitchPresenter';
import type { SegmentedOption } from '../primitives';

/** The first side of an issue's panel: one pane. */
const DETAILS = 'details';

/**
 * A right panel with one switch (docs/ui-structure.md › Switched side
 * panels): an epic page's `Epic · PAY-776`, a project page's `Project ·
 * PAY-776` (their `panes`); one pane (an issue's page, Inbox's item, My
 * work's issue, the Rules page's editor) still draws its switch (`Details`),
 * so every side panel's header has the same shape.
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
  firstLabel?: 'Details' | 'Issue' | 'Rule' | 'Skill' | 'Playbook';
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
  const paged = ['page', 'issue'].every((id) =>
    panes.some((p) => p.value === id),
  );
  const showPane = (next: string) => setPane(next);
  // Only while there's a choice, so ⌘K doesn't offer a no-op.
  useCommandHandler('panel.showPage', () => showPane('page'), paged);
  useCommandHandler('panel.showIssue', () => showPane('issue'), paged);

  // Drawn even with one pane, so every panel's header has one shape.
  const sideSwitch = (
    <SidePanelSwitchPresenter
      panes={panes}
      shown={pane}
      onShow={(next) => {
        if (paged) {
          void runCommand(
            next === 'page' ? 'panel.showPage' : 'panel.showIssue',
            undefined,
          );
        } else showPane(next);
      }}
    />
  );
  return details(sideSwitch, pane);
}
