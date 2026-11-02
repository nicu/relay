import { useEffect } from 'react';
import type { Worklog, WorklogDraft } from '../../shared/data/models';
import { issuesPaletteSelection } from '../../shared/palette';
import { useIssueCursor, WEEK_CURSOR_VIEW } from './useIssueCursor';
import { usePaletteContext } from './usePaletteContext';
import { useSelectedDraft } from './useSelectedDraft';
import { useTimesheetSelection } from './useTimesheetSelection';

/**
 * What's selected on the Timesheet, and what follows it: the right panel's
 * issue or draft, and the palette's selection.
 */
export function useWeekSelection(all: Worklog[], drafts: WorklogDraft[]) {
  const [selection, setSelectionState] = useTimesheetSelection();
  // One worklog selected: its issue shows in the right panel, as on an
  // epic's page; none or several: the week's summary.
  const [, setIssueCursor] = useIssueCursor();
  // Exactly one draft selected: the side panel shows it, kept current.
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
