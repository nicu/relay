import { useState } from 'react';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueCursor, WEEK_CURSOR_VIEW } from '../hooks/useIssueCursor';
import { Icon } from '../primitives';
import { useSelectedDraft } from '../hooks/useSelectedDraft';
import { useTimesheetDraftTools } from '../hooks/useTimesheetDrafts';
import type { InspectorFocus } from './IssueInspectorContainer';
import { pagePanes, type PagePane } from '../view-models/windowPage';
import { PagePanelContainer } from './PagePanelContainer';
import { SidePanelSwitchContainer } from './SidePanelSwitchContainer';
import { TimesheetDraftContainer } from './TimesheetDraftContainer';
import { WeekSummaryContainer } from './WeekSummaryContainer';

/**
 * The Timesheet's right panel: `Week` (time logged in view, by epic) and,
 * while one worklog or draft is selected, its issue; a selected draft says
 * what it proposes and why over the issue, and opens it at one of its Jira
 * signals (`panel.showEvent`).
 */
export function WeekPanelContainer() {
  const [cursor] = useIssueCursor();
  const [draft] = useSelectedDraft();
  const selected = cursor.view === WEEK_CURSOR_VIEW ? cursor.key : null;
  // The signal shown, for the draft it belongs to.
  const [focus, setFocus] = useState<
    (InspectorFocus & { draft: string }) | null
  >(null);
  useCommandHandler(
    'panel.showEvent',
    ({ id, at, tab }) => {
      if (!draft) return;
      setFocus((last) => ({
        ...(id ? { id } : {}),
        ...(tab ? { tab } : {}),
        at,
        n: (last?.n ?? 0) + 1,
        draft: draft.id,
      }));
      void runCommand('panel.showIssue', undefined);
    },
    !!draft,
  );
  const tools = useTimesheetDraftTools();
  const page = {
    label: 'Timesheet',
    lead: <Icon name="calendar" size="sm" />,
    body: <WeekSummaryContainer />,
    padded: true,
    tools,
  };
  return (
    <SidePanelSwitchContainer
      panes={pagePanes(page, selected)}
      preferred="issue"
      reset={selected}
      details={(sideSwitch, pane) => (
        <PagePanelContainer
          switched={{ sideSwitch, shown: pane as PagePane }}
          page={page}
          selected={selected}
          selectedReason={draft && <TimesheetDraftContainer draft={draft} />}
          selectedFocus={focus && focus.draft === draft?.id ? focus : null}
        />
      )}
    />
  );
}
