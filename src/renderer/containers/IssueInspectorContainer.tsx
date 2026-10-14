import { statusView } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { Loader } from '../primitives';
import { useIssueTools } from '../hooks/useIssueTools';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { issueTypeView } from '../view/issueShape';
import { IssuePanelContainer } from './IssuePanelContainer';

/**
 * The right panel on My work and search: the open issue, with only the
 * actions that work today (`useIssueTools`). `bare` leaves out the header,
 * for a switched panel that draws its own (the epic page's).
 */
export function IssueInspectorContainer({
  issueKey,
  bare,
}: {
  issueKey: string | null;
  bare?: boolean;
}) {
  if (!issueKey) return <EmptyPanelPresenter kind="issue" />;
  return <IssueInspector key={issueKey} issueKey={issueKey} bare={bare} />;
}

function IssueInspector({
  issueKey,
  bare,
}: {
  issueKey: string;
  bare?: boolean;
}) {
  const details = useIssueDetails(issueKey);
  const linkFor = useIssueLinks();
  const tools = useIssueTools(issueKey);
  const issue = details.data?.issue;

  const phase = useLoaderVisible(details.status === 'loading');
  if (phase !== 'content') {
    return phase === 'loader' ? <Loader size="panel" label="Loading…" /> : null;
  }
  if (details.status === 'ready' && !details.data) {
    return (
      <MessagePresenter
        title="Not stored locally"
        detail={`${issueKey} isn’t in your synced issues yet.`}
      />
    );
  }

  return (
    <IssuePanelContainer
      view="issue"
      issueKey={issueKey}
      header={
        !bare && (
          <InboxDetailHeaderPresenter
            issueKey={issueKey}
            status={issue ? statusView(issue.status) : undefined}
            type={issueTypeView(issue?.type)}
            keyLink={linkFor(issueKey)}
            {...tools}
          />
        )
      }
    />
  );
}
