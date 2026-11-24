import type { ReactNode } from 'react';
import { statusKind } from '../../shared/workflow';
import { useListedStatus, type IssueSource } from '../data/useListedStatus';
import { StatusIcon } from '../primitives';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import type { InspectorFocus } from './IssueInspectorContainer';
import { PagePanelContainer, type PagePaneSpec } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';

/**
 * A page's right panel under one switch (docs/ui-structure.md › Switched
 * side panels): the page's own pane (`Project`, `Release`, `Releases`,
 * `Epic`, `Timesheet`, `Error`, `Capture`, `Result`) and, while an issue is selected on the page, that
 * issue (`PAY-776`), led by its status from the page's own read
 * (`listed`), known at once. A new selection shows the issue (or, with
 * `preferred="page"`, the page's pane: Errors, Captures, Search).
 */
export function PageSidePanelContainer({
  page,
  selected,
  listed,
  selectedReason,
  selectedFocus,
  toolsKey,
  preferred = 'issue',
  reset = selected,
}: {
  page: PagePaneSpec;
  /** The issue selected on the page. */
  selected: string | null;
  /** Where the page lists its issues, for the selected one's status. */
  listed?: IssueSource;
  /** Over the selected issue's description: why it's selected (a timesheet draft). */
  selectedReason?: ReactNode;
  /** An event the selected issue opens at (a draft's signal). */
  selectedFocus?: InspectorFocus | null;
  /** Whose actions the header has on the page's pane (an epic's). */
  toolsKey?: string;
  /**
   * The pane a new selection shows: the issue, else the page's own (a list
   * page's item, Errors' error before the issue it was about).
   */
  preferred?: PagePane;
  /** What counts as a new selection; default the issue (a list page: its item). */
  reset?: unknown;
}) {
  const status = useListedStatus(listed, selected);
  const selectedLead = status && <StatusIcon kind={statusKind(status)} />;
  return (
    <SidePanelSwitchContainer
      panes={pagePanes(page, selected, selectedLead)}
      preferred={preferred}
      reset={reset}
      details={(sideSwitch, pane) => (
        <PagePanelContainer
          switched={{ sideSwitch, shown: pane as PagePane }}
          page={page}
          selected={selected}
          selectedLead={selectedLead}
          selectedReason={selectedReason}
          selectedFocus={selectedFocus}
          toolsKey={toolsKey}
        />
      )}
    />
  );
}
