import { useSelectedDraft } from '../hooks/useSelectedDraft';
import { TimesheetDraftContainer } from './TimesheetDraftContainer';

/**
 * Over the Timesheet's peek: the selected draft's card (what it proposes,
 * why, Accept, Discard), when the issue peeked at is its own.
 */
export function TimesheetPeekReasonContainer({
  issueKey,
}: {
  issueKey: string;
}) {
  const [draft] = useSelectedDraft();
  if (!draft || draft.issueKey !== issueKey) return null;
  return <TimesheetDraftContainer draft={draft} />;
}
