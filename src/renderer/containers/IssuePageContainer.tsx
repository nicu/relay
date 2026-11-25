import { issueTypeKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useIssueHeader } from '../hooks/useIssueHeader';
import { usePaletteContext } from '../hooks/usePaletteContext';
import { IssueHeaderPresenter } from '../presenters/IssueHeaderPresenter';
import type { IssueViewControls } from '../view-models/issuesView';
import { EpicPageContainer } from './EpicPageContainer';
import { IssuePanelContainer } from './IssuePanelContainer';

/**
 * An issue's own page, shown in its tab: the issue at full size
 * (`IssuePanelContainer`, docs/ui-structure.md › One issue view), its
 * Details, Development, Links and Related the rail (`IssueRailContainer`).
 * An epic's is the epic page (`EpicPageContainer`) under the same header.
 */
export function IssuePageContainer({ issueKey }: { issueKey: string }) {
  return <IssuePage key={issueKey} issueKey={issueKey} />;
}

function IssuePage({ issueKey }: { issueKey: string }) {
  const details = useIssueDetails(issueKey).data;
  const issue = details?.issue;
  const isEpic = issueTypeKind(issue?.type) === 'epic';
  const view = useIssueHeader(issueKey, { size: 'full' });

  // The command palette offers issue commands for this issue (an epic's
  // page publishes its own: the epic, or its selected issues).
  usePaletteContext(
    issue && !isEpic
      ? {
          kinds: ['issue'],
          count: 1,
          key: issueKey,
          type: issue.type,
          title: issue.summary,
          issueKeys: [issueKey],
          page: true,
        }
      : null,
  );

  if (details && isEpic) {
    return (
      <EpicPageContainer
        issueKey={issueKey}
        details={details}
        // The epic's page adds New issue and its view's controls.
        header={(controls?: IssueViewControls) => (
          <IssueHeaderPresenter view={view} controls={controls} />
        )}
      />
    );
  }
  // Not stored yet: fetched from Jira under the page loader, whatever its
  // type (`issue:<key>`, so an epic's page carries it on); a failed fetch
  // says why, under the same header.
  return <IssuePanelContainer size="full" issueKey={issueKey} />;
}
