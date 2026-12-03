import { useEffect } from 'react';
import type { Worklog, WorklogDraft } from '../../shared/data/models';
import { issuesPaletteSelection } from '../../shared/palette';
import { useIssueCursor, WEEK_CURSOR_VIEW } from './useIssueCursor';
import { usePaletteContext } from './usePaletteContext';
import { useSelectedDraft } from './useSelectedDraft';
import { useTimesheetSelection } from './useTimesheetSelection';

/**
 * What's selected on the Timesheet, and what follows it: the peek's issue
 * or draft, and the palette's selection.
 */
export function useWeekSelection(all: Worklog[], drafts: WorklogDraft[]) {
  const [selection, setSelectionState] = useTimesheetSelection();
  // Exactly one draft selected: the peek shows its card, kept current.
  const [, setSelectedDraft] = useSelectedDraft();
  const selectedDraft =
    selection.size === 1 ? drafts.find((d) => selection.has(d.id)) : undefined;
  useEffect(() => {
    setSelectedDraft(selectedDraft ?? null);
  }, [selectedDraft, setSelectedDraft]);
  useEffect(() => () => setSelectedDraft(null), [setSelectedDraft]);

  // The palette offers issue commands for the selected worklogs' issues.
  usePaletteContext(
    issuesPaletteSelection(
      all
        .filter((w) => selection.has(w.id))
        .map((w) => ({
          key: w.issueKey,
          type: w.issueType,
          title: w.issueSummary,
        })),
    ),
  );

  const [, setIssueCursor] = useIssueCursor();
  // One worklog or draft selected: the cursor's issue, the one Space peeks at.
  const setSelection = (next: ReadonlySet<string>) => {
    setSelectionState(next);
    const only =
      next.size === 1
        ? [...all, ...drafts].find((w) => next.has(w.id))
        : undefined;
    setIssueCursor({ view: WEEK_CURSOR_VIEW, key: only?.issueKey ?? null });
  };

  return [selection, setSelection] as const;
}
