import { standupPlaces } from '../../shared/standup';
import { useStandup, useStandupIssues } from '../data/useStandup';
import { useIssueViewKeys } from '../hooks/useIssueViewKeys';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { useViewFolds } from '../hooks/useListFilter';
import { useNow } from '../hooks/useNow';
import { Loader } from '../primitives';
import { toViewItem } from '../view-models/issueRow';
import { standupGroups, standupTag } from '../view-models/standup';
import { IssueListContainer } from './IssueListContainer';

/**
 * A standup item in Inbox: the day's standup issues as the Activity page's
 * Standup view groups them (Yesterday, Today, Blockers), each with its
 * activity as a pill, scrolling with the panel. Its selection, keys, row
 * menu and ⌘K's selection are every issue list's (`useIssueViewKeys`):
 * Enter or a double-click opens an issue, Space peeks.
 */
export function InboxStandupContainer({ date }: { date: string }) {
  const standup = useStandup(date).data;
  const issues = useStandupIssues(date).data;
  const now = useNow();
  const keys = useIssueViewKeys({ viewId: 'standup', issues: issues ?? [] });
  // Folded groups: the view's, kept by main (store `views`).
  const { folded, setFolded } = useViewFolds('standup');
  const phase = useLoaderVisible(!standup || !issues);
  if (!standup || !issues) {
    return (
      phase === 'loader' && <Loader size="inline" label="Loading standup…" />
    );
  }

  const places = standupPlaces(standup);
  // A list: no header for a section with nothing in it.
  const groups = standupGroups(standup, issues)
    .filter((group) => group.issues.length > 0)
    .map((group) => ({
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
      selection={keys.selection}
      onSelectionChange={keys.onSelectionChange}
      collapsed={folded}
      onCollapsedChange={setFolded}
      onActivate={keys.onActivate}
      onKeyDown={keys.onKeyDown}
      onIssueMenu={keys.onIssueMenu}
      outerScroll
    />
  );
}
