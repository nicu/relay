import { shownKey } from '../../shared/new-issue';
import type { ReactNode } from 'react';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueTools } from '../hooks/useIssueTools';
import { useSwitchedPane } from '../hooks/useSwitchedPane';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { SwitchedPanelHeaderPresenter } from '../presenters/SwitchedPanelHeaderPresenter';
import type { SegmentedOption } from '../primitives';
import { IssueInspectorContainer } from './IssueInspectorContainer';

export type PagePane = 'page' | 'issue';

/** A page panel's own pane: its tab and its body. */
export interface PagePaneSpec {
  label: string;
  lead?: ReactNode;
  body: ReactNode;
  /**
   * The body is laid out in the panel's usual padded scroll (a summary),
   * not on its own (a rail).
   */
  padded?: boolean;
}

/**
 * Something selected on a page that isn't an issue (a timesheet draft with
 * none yet): shown in the selected issue's place, under its own pill.
 */
export interface SelectedPaneSpec {
  /** Changes with the selection, so a new one shows its pane again. */
  id: string;
  label: string;
  lead?: ReactNode;
  body: ReactNode;
}

/** The panes of a page's panel: the page's, then the selected issue's (or thing's). */
export function pagePanes(
  page: Pick<PagePaneSpec, 'label' | 'lead'>,
  selected: string | null,
  selectedLead?: ReactNode,
  selectedPane?: SelectedPaneSpec,
): SegmentedOption<PagePane>[] {
  return [
    { value: 'page', label: page.label, lead: page.lead },
    ...(selected
      ? [
          {
            value: 'issue' as const,
            label: shownKey(selected),
            issueKey: true,
            lead: selectedLead,
          },
        ]
      : selectedPane
        ? [
            {
              value: 'issue' as const,
              label: selectedPane.label,
              lead: selectedPane.lead,
            },
          ]
        : []),
  ];
}

/**
 * A page's right panel (an epic's, the Timesheet's): the page's own pane and,
 * while an issue is selected on the page, that issue as My work's panel
 * shows it. The header stays put; only the body swaps. Every new selection
 * shows the issue; the page's pane lasts until the selection changes.
 *
 * Under a side panel's switch (an epic's page, `switched`), that switch
 * names the panes and picks the one shown; alone (the Timesheet), the
 * panel has its own pills and handles `panel.showPage` / `panel.showIssue`.
 */
export function PagePanelContainer({
  switched,
  page,
  selected,
  selectedLead,
  selectedReason,
  selectedPane,
  toolsKey,
}: {
  /**
   * The side panel's switch (it has these panes; null: nothing selected,
   * the pills alone) and the pane it shows.
   */
  switched?: { sideSwitch: ReactNode; shown: PagePane };
  page: PagePaneSpec;
  /** The issue selected on the page, if any. */
  selected: string | null;
  /** Before the selected issue's key (its status). */
  selectedLead?: ReactNode;
  /** Over the selected issue's description: why it's selected (a timesheet draft). */
  selectedReason?: ReactNode;
  /** Selected and not an issue: its own pane in the issue's place. */
  selectedPane?: SelectedPaneSpec;
  /** Whose actions the header has on the page's pane (the epic's); none: none. */
  toolsKey?: string;
}) {
  const panes = pagePanes(page, selected, selectedLead, selectedPane);
  const [own, show] = useSwitchedPane(
    panes.map((pane) => pane.value),
    { preferred: 'issue', reset: selected ?? selectedPane?.id ?? null },
  );
  const alone = !switched && (!!selected || !!selectedPane);
  // Only while there's a choice, so ⌘K doesn't offer a no-op.
  useCommandHandler('panel.showPage', () => show('page'), alone);
  useCommandHandler('panel.showIssue', () => show('issue'), alone);
  const shown = switched?.shown ?? own;

  // The header's actions are the shown pane's issue's.
  const toolsFor = shown === 'issue' && selected ? selected : toolsKey;
  const tools = useIssueTools(toolsFor ?? '');

  return (
    <DetailPanelLayout
      bare={!(shown === 'page' ? page.padded : !selected && !!selectedPane)}
      header={
        <SwitchedPanelHeaderPresenter
          sideSwitch={switched?.sideSwitch}
          label="Side panel"
          panes={panes}
          shown={shown}
          onShow={(pane) =>
            void runCommand(
              pane === 'page' ? 'panel.showPage' : 'panel.showIssue',
              undefined,
            )
          }
          {...(toolsFor ? tools : { tools: [] })}
        />
      }
      body={
        shown === 'issue' && selected ? (
          <IssueInspectorContainer
            issueKey={selected}
            bare
            reason={selectedReason}
          />
        ) : shown === 'issue' && selectedPane ? (
          selectedPane.body
        ) : (
          page.body
        )
      }
    />
  );
}
