import type { EpicProgress } from '../../shared/epic';
import type { IssueDetails } from '../../shared/data/queries';
import type { EpicIssues } from '../hooks/useEpicIssues';
import type { useEpicSelection } from '../hooks/useEpicSelection';
import { usePersistentState } from '../hooks/usePersistentState';
import { MessagePresenter } from '../presenters/MessagePresenter';
import type { IssuesViewMode } from '../presenters/ViewModeSwitchPresenter';
import type { IssueLinkActions } from '../primitives';
import { EpicTimelineContainer } from './EpicTimelineContainer';
import { IssueBoardContainer } from './IssueBoardContainer';
import { IssueListContainer } from './IssueListContainer';

/** An epic's issues: why there are none, or its timeline, board or list. */
export function EpicIssuesContainer({
  issues,
  selection,
  mode,
  details,
  progress,
  error,
  now,
  linkFor,
}: {
  issues: EpicIssues;
  selection: ReturnType<typeof useEpicSelection>;
  mode: IssuesViewMode;
  details: Pick<IssueDetails, 'dueDate'>;
  progress: EpicProgress | undefined;
  error?: string;
  now: number;
  linkFor: (key: string) => IssueLinkActions & { href: string };
}) {
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.epic.collapsed',
    [],
  );
  if (issues.all.length === 0) {
    return (
      <MessagePresenter
        title="No issues in this epic"
        detail={error ?? 'Issues added to it in Jira show up here.'}
        tone={error ? 'error' : 'quiet'}
      />
    );
  }
  if (issues.theirs.length === 0) {
    return (
      <MessagePresenter
        title="No issues match these filters"
        detail="Change a filter, or clear them."
        tone="quiet"
      />
    );
  }
  if (mode === 'board') {
    return (
      <IssueBoardContainer
        groups={issues.groups}
        {...selection.list}
        columns={issues.columns}
      />
    );
  }
  const list = {
    groups: issues.groups,
    ...selection.list,
    collapsed,
    onCollapsedChange: setCollapsed,
    flat: issues.view.display.grouping === 'none',
    outerScroll: true,
  };
  if (mode === 'timeline') {
    return (
      <EpicTimelineContainer
        issues={issues.theirs}
        dueDate={details.dueDate}
        progress={progress}
        people={issues.people}
        now={now}
        linkFor={linkFor}
        list={list}
      />
    );
  }
  return <IssueListContainer {...list} />;
}
