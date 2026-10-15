import type { ReactNode } from 'react';
import { epicTone, statusKind } from '../../shared/workflow';
import { useEpicPage } from '../data/useEpicPage';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { epicCursorView, useIssueCursor } from '../hooks/useIssueCursor';
import { useIssueTools } from '../hooks/useIssueTools';
import { useSwitchedPane } from '../hooks/useSwitchedPane';
import { DetailPanelLayout } from '../layouts/DetailPanelLayout';
import { SwitchedPanelHeaderPresenter } from '../presenters/SwitchedPanelHeaderPresenter';
import { StatusIcon, Swatch, Text, type PanelTab } from '../primitives';
import { IssueInspectorContainer } from './IssueInspectorContainer';

type EpicPane = 'epic' | 'issue';

/**
 * An epic page's right panel: `Epic` (its own sections, `rail`) and, while
 * an issue is selected in its list or board, that issue as My work's panel
 * shows it. The header stays put; only the body swaps. Every new selection
 * shows the issue; Epic lasts until the selection changes.
 */
export function EpicPanelContainer({
  epicKey,
  rail,
}: {
  epicKey: string;
  rail: ReactNode;
}) {
  const [cursor] = useIssueCursor();
  const selected = cursor.view === epicCursorView(epicKey) ? cursor.key : null;
  // The selected issue's status from the epic's list: known at once.
  const child = useEpicPage(epicKey).data?.children.find(
    (issue) => issue.key === selected,
  );

  const panes: PanelTab<EpicPane>[] = [
    { value: 'epic', label: 'Epic', lead: <Swatch tone={epicTone(epicKey)} /> },
    ...(selected
      ? [
          {
            value: 'issue' as const,
            label: <Text variant="issueKey">{selected}</Text>,
            lead: child && <StatusIcon kind={statusKind(child.status)} />,
          },
        ]
      : []),
  ];
  const [shown, show] = useSwitchedPane(
    panes.map((pane) => pane.value),
    { preferred: 'issue', reset: selected },
  );
  // Only while there's a choice, so ⌘K doesn't offer a no-op.
  useCommandHandler('epic.showEpicPanel', () => show('epic'), !!selected);
  useCommandHandler('epic.showIssuePanel', () => show('issue'), !!selected);

  // The header's actions are the shown pane's issue's.
  const tools = useIssueTools(
    shown === 'issue' && selected ? selected : epicKey,
  );

  return (
    <DetailPanelLayout
      bare
      header={
        <SwitchedPanelHeaderPresenter
          label="Side panel"
          panes={panes}
          shown={shown}
          onShow={(pane) =>
            void runCommand(
              pane === 'epic' ? 'epic.showEpicPanel' : 'epic.showIssuePanel',
              undefined,
            )
          }
          {...tools}
        />
      }
      body={
        shown === 'issue' && selected ? (
          <IssueInspectorContainer issueKey={selected} bare />
        ) : (
          rail
        )
      }
    />
  );
}
