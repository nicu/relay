import { useState } from 'react';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useIssueCursor, WEEK_CURSOR_VIEW } from '../hooks/useIssueCursor';
import { Icon } from '../primitives';
import { useSelectedDraft } from '../hooks/useSelectedDraft';
import type { InspectorFocus } from './IssueInspectorContainer';
import { PagePanelContainer } from './PagePanelContainer';
import { TimesheetDraftContainer } from './TimesheetDraftContainer';
import { WeekSummaryContainer } from './WeekSummaryContainer';

/**
 * The Timesheet's right panel: `Week` (time logged in view, by epic) and,
 * while one worklog or draft is selected, its issue; a selected draft says
 * what it proposes and why over the issue, and opens it at one of its Jira
 * signals (`timesheet.showSignal`).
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
    'timesheet.showSignal',
    ({ id, at }) => {
      if (!draft) return;
      setFocus((last) => ({
        ...(id ? { id } : {}),
        at,
        n: (last?.n ?? 0) + 1,
        draft: draft.id,
      }));
      void runCommand('panel.showIssue', undefined);
    },
    !!draft,
  );
  return (
    <PagePanelContainer
      page={{
        label: 'Timesheet',
        lead: <Icon name="calendar" size="sm" />,
        body: <WeekSummaryContainer />,
        padded: true,
      }}
      selected={selected}
      selectedReason={draft && <TimesheetDraftContainer draft={draft} />}
      selectedFocus={focus && focus.draft === draft?.id ? focus : null}
    />
  );
}
