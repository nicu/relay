import { useState } from 'react';
import { standupPlaces } from '../../shared/standup';
import { useStandup, useStandupIssues } from '../data/useStandup';
import { runCommand } from '../hooks/useCommands';
import { useNow } from '../hooks/useNow';
import { usePersistentState } from '../hooks/usePersistentState';
import { toViewItem } from '../view-models/issueRow';
import { standupGroups, standupTag } from '../view-models/standup';
import { IssueListContainer } from './IssueListContainer';

/**
 * A standup item in Inbox: the day's standup issues as the Activity page's
 * Standup view groups them (Yesterday, Today, Blockers), each with its
 * activity as a pill, scrolling with the panel. Enter or a double-click
 * peeks at an issue.
 */
export function StandupContainer({ date }: { date: string }) {
  const standup = useStandup(date).data;
  const issues = useStandupIssues(date).data;
  const now = useNow();
  const [selection, setSelection] = useState<ReadonlySet<string>>(new Set());
  const [collapsed, setCollapsed] = usePersistentState<string[]>(
    'relay.standup.inbox.collapsed',
    [],
  );
  if (!standup || !issues) return null;

  const places = standupPlaces(standup);
  const groups = standupGroups(standup, issues).map((group) => ({
    ...group,
    issues: group.issues.map((issue) => {
      const place = places.get(issue.key);
      return {
        ...toViewItem(issue, now),
        ...(place ? { tag: standupTag(place.line) } : {}),
      };
    }),
  }));
  return (
    <IssueListContainer
      groups={groups}
      selection={selection}
      onSelectionChange={setSelection}
      collapsed={collapsed}
      onCollapsedChange={setCollapsed}
      onActivate={([key]) => void runCommand('issue.peek', { key })}
      outerScroll
    />
  );
}
