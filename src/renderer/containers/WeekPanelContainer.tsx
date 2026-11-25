import { useState } from 'react';
import { useCommandHandler } from '../hooks/useCommands';
import { useIssueCursor, WEEK_CURSOR_VIEW } from '../hooks/useIssueCursor';
import { useSelectedDraft } from '../hooks/useSelectedDraft';
import {
  IssueInspectorContainer,
  type InspectorFocus,
} from './IssueInspectorContainer';
import { TimesheetDraftContainer } from './TimesheetDraftContainer';

/**
 * The Timesheet's right side: the selected worklog's or draft's issue, else
 * the empty panel. A selected draft says what it proposes and why over the
 * issue, and opens it at one of its Jira signals (`panel.showEvent`).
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
    },
    !!draft,
  );
  return (
    <IssueInspectorContainer
      issueKey={selected}
      reason={draft && <TimesheetDraftContainer draft={draft} />}
      focus={focus && focus.draft === draft?.id ? focus : null}
    />
  );
}
