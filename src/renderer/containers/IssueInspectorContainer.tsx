import type { ReactNode } from 'react';
import { statusView } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useAskAssistant } from '../hooks/useAskAssistant';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useLoaderVisible } from '../hooks/useLoaderVisible';
import { Loader } from '../primitives';
import { useIssueTools } from '../hooks/useIssueTools';
import { EmptyPanelPresenter } from '../presenters/EmptyPanelPresenter';
import { InboxDetailHeaderPresenter } from '../presenters/InboxDetailHeaderPresenter';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { issueTypeView } from '../view-models/issueRow';
import { IssuePanelContainer } from './IssuePanelContainer';

/**
 * The right panel on My work and search: the open issue, with only the
 * actions that work today (`useIssueTools`). `bare` leaves out the header,
 * for a switched panel that draws its own (the epic page's).
 */
export function IssueInspectorContainer({
  issueKey,
  bare,
  sideSwitch,
  reason,
  focus,
}: {
  issueKey: string | null;
  bare?: boolean;
  /** First in its header: the side panel's `Issue | ✦ Assistant` switch. */
  sideSwitch?: ReactNode;
  /** Over the description: why the page shows it (a timesheet draft). */
  reason?: ReactNode;
  /** An event to open at (a draft's signal), by id or else time. */
  focus?: InspectorFocus | null;
}) {
  if (!issueKey) return <EmptyPanelPresenter kind="issue" />;
  return (
    <IssueInspector
      key={issueKey}
      issueKey={issueKey}
      bare={bare}
      sideSwitch={sideSwitch}
      reason={reason}
      focus={focus}
    />
  );
}

/**
 * An event the inspector opens at; a new `n` opens it again. `tab`: where
 * to open when there's no event to find (a worklog: Worklogs).
 */
export interface InspectorFocus {
  id?: string;
  at: number;
  tab?: 'activity' | 'worklogs';
  n: number;
}

function IssueInspector({
  issueKey,
  bare,
  sideSwitch,
  reason,
  focus,
}: {
  issueKey: string;
  bare?: boolean;
  sideSwitch?: ReactNode;
  reason?: ReactNode;
  focus?: InspectorFocus | null;
}) {
  const details = useIssueDetails(issueKey);
  const linkFor = useIssueLinks();
  const tools = useIssueTools(issueKey);
  const assistant = useAskAssistant(issueKey);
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

  // The event by id, else the one at that time (drafts made before ids).
  const activity = details.data?.activity ?? [];
  const focusEvent = focus
    ? (activity.find((e) => e.id === focus.id) ??
      activity.find((e) => e.at === focus.at))
    : undefined;
  return (
    <IssuePanelContainer
      key={focus?.n ?? 0}
      view="issue"
      issueKey={issueKey}
      reason={reason}
      focusEvent={focusEvent}
      startTab={focus ? (focus.tab ?? 'activity') : undefined}
      header={
        !bare && (
          <InboxDetailHeaderPresenter
            sideSwitch={sideSwitch}
            assistant={assistant}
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
