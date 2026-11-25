import type { ReactNode } from 'react';
import { useIssueDetails } from '../data/useIssueDetails';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { IssuePanelContainer } from './IssuePanelContainer';

/**
 * An issue beside a list (docs/ui-structure.md › One issue view): a peek,
 * or a split page's selected issue (Triage's, the Timesheet's), at the peek
 * size; the empty panel with none. `focus` opens it at a signal or a
 * comment; `crumb` is a peek's way back over a page's rail.
 */
export function IssueInspectorContainer({
  issueKey,
  crumb,
  reason,
  focus,
  highlight,
}: {
  issueKey: string | null;
  /** A peek's way back over a page's rail. */
  crumb?: ReactNode;
  /** Above the description: why it's selected (a draft, Triage's suggestions). */
  reason?: ReactNode;
  /** A Jira change it opens at (a draft's or Activity's signal), or a comment. */
  focus?: InspectorFocus | null;
  /** Words marked wherever the issue shows them (what a search found in it). */
  highlight?: readonly string[];
}) {
  if (!issueKey) return <EmptyPanelPresenter kind="issue" />;
  return (
    <IssueInspector
      key={issueKey}
      issueKey={issueKey}
      crumb={crumb}
      reason={reason}
      focus={focus}
      highlight={highlight}
    />
  );
}

/** Where the issue opens: a change by id or time, or a comment by id. */
export interface InspectorFocus {
  id?: string;
  /** A comment to open at, by id (a search result's): yours too, which Activity leaves out. */
  comment?: string;
  at: number;
  tab?: 'activity' | 'worklogs';
  /** Counts openings: the same one opened again scrolls to it again. */
  n: number;
}

function IssueInspector({
  issueKey,
  crumb,
  reason,
  focus,
  highlight,
}: {
  issueKey: string;
  crumb?: ReactNode;
  reason?: ReactNode;
  focus?: InspectorFocus | null;
  highlight?: readonly string[];
}) {
  // The event by id, else the one at that time (drafts made before ids).
  const activity = useIssueDetails(issueKey).data?.activity ?? [];
  const focusEvent =
    focus && !focus.comment
      ? (activity.find((e) => e.id === focus.id) ??
        activity.find((e) => e.at === focus.at))
      : undefined;
  return (
    <IssuePanelContainer
      key={focus?.n ?? 0}
      size="peek"
      issueKey={issueKey}
      crumb={crumb}
      reason={reason}
      focusEvent={focusEvent}
      focusComment={focus?.comment}
      highlight={highlight}
      startTab={focus && !focus.comment ? (focus.tab ?? 'activity') : undefined}
    />
  );
}
