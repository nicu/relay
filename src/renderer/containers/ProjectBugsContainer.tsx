import { useMemo } from 'react';
import type { BugRangeKind } from '../../shared/bug-evidence';
import { projectList } from '../../shared/data/queries';
import { useBounceBacks, useBugHotspots } from '../data/useBugs';
import { useIssueList } from '../data/useIssueList';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { usePersistentState } from '../hooks/usePersistentState';
import { ProjectBugsLayout } from '../layouts/ProjectBugsLayout';
import { BugBarsPresenter } from '../presenters/BugBarsPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { Segmented } from '../primitives';
import {
  bounceGroup,
  bugRangeOptions,
  componentBars,
  fileBars,
} from '../view-models/projectBugs';
import { IssueListContainer } from './IssueListContainer';
import type { TimelineListProps } from './IssuesPageContainer';

/**
 * A project's Bugs view (board 6): where its bug fixes land, its bugs by
 * component, and its bounce-backs as the list's rows, over 30 or 90 days or
 * since its last release (`bugs.setRange`, kept per window). A file opens
 * what changed it (`knowledge.openFile`). Counts only, from what Jira and
 * git record.
 */
export function ProjectBugsContainer({
  projectKey,
  list,
}: {
  projectKey: string;
  list: TimelineListProps;
}) {
  const [range, setRange] = usePersistentState<BugRangeKind>(
    'relay.project.bugsRange',
    '90d',
  );
  useCommandHandler('bugs.setRange', ({ range: next }) => setRange(next));
  const hotspots = useBugHotspots(projectKey, range).data;
  const bounces = useBounceBacks(projectKey, range).data;
  const issues = useIssueList(projectList(projectKey)).data;
  const now = useNow();
  const stored = useMemo(
    () => new Map((issues ?? []).map((issue) => [issue.key, issue])),
    [issues],
  );
  const groups = useMemo(
    () => bounceGroup(projectKey, bounces?.issues ?? [], stored, now),
    [projectKey, bounces, stored, now],
  );
  const files = useMemo(
    () =>
      hotspots
        ? fileBars(hotspots).map((bar, index) => {
            const { repo, path } = hotspots.files[index];
            return {
              ...bar,
              onOpen: () =>
                void runCommand('knowledge.openFile', { repo, path }),
            };
          })
        : [],
    [hotspots],
  );
  const label = hotspots?.range.label ?? '';
  return (
    <ProjectBugsLayout
      range={
        <Segmented
          testId="bugs-range"
          label="Bugs over"
          options={bugRangeOptions(hotspots?.lastRelease ?? null)}
          value={range}
          onChange={(next) => void runCommand('bugs.setRange', { range: next })}
        />
      }
      files={
        <BugBarsPresenter
          testId="bug-hotspots"
          title="Where bug fixes land"
          detail={`files changed by commits naming a Bug, ${label}`}
          rows={files}
          empty="No file was changed by fixes for two bugs or more."
        />
      }
      components={
        <BugBarsPresenter
          testId="bugs-by-component"
          title="By component"
          detail={`bugs created, and how many reopened, ${label}`}
          rows={hotspots ? componentBars(hotspots) : []}
          empty="No bug was created."
        />
      }
      bounces={
        groups.length > 0 ? (
          <IssueListContainer {...list} groups={groups} />
        ) : (
          <MessagePresenter
            testId="bounce-backs-empty"
            title="No bounce-backs"
            detail={`No issue was reopened, or moved between the same two statuses 3 times, ${label}.`}
            tone="quiet"
          />
        )
      }
    />
  );
}
