import { shownKey } from '../../shared/new-issue';
import type { ReactNode } from 'react';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueTools } from '../hooks/useIssueTools';
import { useSwitchedPane } from '../hooks/useSwitchedPane';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { SwitchedPanelHeaderPresenter } from '../presenters/SwitchedPanelHeaderPresenter';
import { Text, type PanelTab } from '../primitives';
import { IssueInspectorContainer } from './IssueInspectorContainer';

type Pane = 'page' | 'issue';

/**
 * A page's right panel (an epic's, the Timesheet's): the page's own pane and,
 * while an issue is selected on the page, that issue as My work's panel
 * shows it. The header stays put; only the body swaps. Every new selection
 * shows the issue; the page's pane lasts until the selection changes.
 */
export function PagePanelContainer({
  page,
  selected,
  selectedLead,
  toolsKey,
}: {
  /**
   * The page's own pane: its tab and its body. `padded`: the body is laid
   * out in the panel's usual padded scroll (a summary), not on its own (a
   * rail).
   */
  page: {
    label: ReactNode;
    lead?: ReactNode;
    body: ReactNode;
    padded?: boolean;
  };
  /** The issue selected on the page, if any. */
  selected: string | null;
  /** Before the selected issue's key (its status). */
  selectedLead?: ReactNode;
  /** Whose actions the header has on the page's pane (the epic's); none: none. */
  toolsKey?: string;
}) {
  const panes: PanelTab<Pane>[] = [
    { value: 'page', label: page.label, lead: page.lead },
    ...(selected
      ? [
          {
            value: 'issue' as const,
            label: <Text variant="issueKey">{shownKey(selected)}</Text>,
            lead: selectedLead,
          },
        ]
      : []),
  ];
  const [shown, show] = useSwitchedPane(
    panes.map((pane) => pane.value),
    { preferred: 'issue', reset: selected },
  );
  // Only while there's a choice, so ⌘K doesn't offer a no-op.
  useCommandHandler('panel.showPage', () => show('page'), !!selected);
  useCommandHandler('panel.showIssue', () => show('issue'), !!selected);

  // The header's actions are the shown pane's issue's.
  const toolsFor = shown === 'issue' && selected ? selected : toolsKey;
  const tools = useIssueTools(toolsFor ?? '');

  return (
    <DetailPanelLayout
      bare={!(shown === 'page' && page.padded)}
      header={
        <SwitchedPanelHeaderPresenter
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
          <IssueInspectorContainer issueKey={selected} bare />
        ) : (
          page.body
        )
      }
    />
  );
}
