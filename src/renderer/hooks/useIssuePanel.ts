import type { InboxIssue } from '../../shared/data/inbox';
import { NO_FIELD_ASSISTANT } from '../../shared/field-suggestions';
import {
  activityIsNew,
  commentIsNew,
  detailsMessage,
  eventIsNew,
  mergeActivity,
  type ActivityItem,
} from '../../shared/issue-thread';
import { useIssueDetails } from '../data/useIssueDetails';
import { useIssueFieldAssistant } from '../data/useFieldAssistant';
import { useKnowledgeIssueEvidence } from '../data/useKnowledge';
import { issueThreadTabs } from '../view-models/issuePanel';
import { useIssueSeen } from './useIssueSeen';
import { useStore } from './useStore';
import type { IssueComment } from '../../shared/data/models';

/**
 * What an issue's panel reads: its details, what's listed in its tabs, and
 * what's new since you last saw it. Comments and changes after that are
 * new; leaving the issue marks it seen.
 */
export function useIssuePanel(issueKey: string, known?: InboxIssue) {
  const details = useIssueDetails(issueKey);
  // The work that changed the same files as its commits: the Overlapping work tab.
  const sameFiles = useKnowledgeIssueEvidence(issueKey).data?.sameFiles ?? null;
  const connection = useStore('jira.connection');
  const { worklogsMineOnly } = useStore('app.preferences');
  const fieldAssistant =
    useIssueFieldAssistant(issueKey).data ?? NO_FIELD_ASSISTANT;
  const me =
    connection?.status === 'connected' ? connection.account : undefined;

  const data = details.data ?? undefined;
  const seenAt = useIssueSeen(issueKey, data?.seenAt ?? null);
  // Not stored locally: no description or thread to show.
  const hasDetails = !(details.status === 'ready' && !data);
  const fetched = data?.detailsSyncedAt != null;
  const loading = details.status === 'loading' || details.refreshing;
  const stored = fetched ? data : undefined;

  const mine = (entry: { author?: { id: string } }) =>
    !!me && entry.author?.id === me.id;
  const comments = stored?.comments ?? [];
  const worklogs = stored?.worklogs ?? [];
  // Only mine (preference `worklogsMineOnly`); the total counts everyone's.
  const listedWorklogs = worklogsMineOnly ? worklogs.filter(mine) : worklogs;
  // Jira's history and the Assistant's work on the fields, oldest first.
  const activity = mergeActivity(data?.activity ?? [], fieldAssistant.events);
  const itemIsNew = (item: ActivityItem) => activityIsNew(item, seenAt);

  return {
    data,
    /** The stored issue, else what the caller knew of it. */
    issue: data?.issue ?? known,
    hasDetails,
    fetched,
    /** Reading it for the first time. */
    loadingFirst: details.status === 'loading',
    state: fetched
      ? ('ready' as const)
      : loading
        ? ('loading' as const)
        : ('unavailable' as const),
    message: detailsMessage(details.error),
    me,
    mine,
    comments,
    worklogs,
    listedWorklogs,
    activity,
    attachments: stored?.attachments ?? [],
    commentIsNew: (comment: IssueComment) =>
      commentIsNew(comment, seenAt, mine(comment)),
    eventIsNew: (event: Parameters<typeof eventIsNew>[0]) =>
      eventIsNew(event, seenAt),
    itemIsNew,
    sameFiles,
    tabs: issueThreadTabs({
      hasDetails,
      fetched,
      comments: comments.length,
      activity: activity.length,
      activityNew: activity.some(itemIsNew),
      worklogs: listedWorklogs.length,
      sameFiles: sameFiles?.issues.length ?? 0,
    }),
  };
}

export type IssuePanel = ReturnType<typeof useIssuePanel>;
