import type { InboxEvent } from '../../shared/data/inbox';
import type { IssueComment, IssueWorklog } from '../../shared/data/models';
import type { FieldAssistantEvent } from '../../shared/field-suggestions';
import { commentIdOf } from '../../shared/inbox-text';
import {
  noWorklogsText,
  threadOrder,
  threadStart,
  worklogSummary,
  type ActivityItem,
  type ThreadTab,
} from '../../shared/issue-thread';
import { ownCommentEntries, useActivityMenu } from '../hooks/useActivityMenu';
import { runCommand } from '../hooks/useCommands';
import type { MenuEntry } from '../hooks/useContextMenu';
import type { IssueComposer } from '../hooks/useIssueComposer';
import type { IssuePanel } from '../hooks/useIssuePanel';
import { useNow } from '../hooks/useNow';
import { useStore } from '../hooks/useStore';
import type { useThreadEarlier } from '../hooks/useThreadEarlier';
import { IssueThreadPresenter } from '../presenters/IssueThreadPresenter';
import type { RenderAttachment } from '../presenters/MarkdownPresenter';
import { NewDivider } from '../primitives';
import { commentFindText } from '../view-models/activityEntry';
import { richImageOf } from '../view-models/richImages';
import { ActivityEntryContainer } from './ActivityEntryContainer';
import { IssueComposerContainer } from './IssueComposerContainer';
import { OverlappingWorkContainer } from './OverlappingWorkContainer';
import { ThreadListContainer, type ThreadRow } from './ThreadListContainer';
import { WorklogEntryContainer } from './WorklogEntryContainer';

/**
 * The open tab's thread: its rows (virtual lists in the panel's scroll,
 * entries after the first with a hairline) and, in a long one, what's left
 * out. Overlapping work is the issues that changed the files its commits
 * change, drawn as every list of issues (`OverlappingWorkContainer`). One
 * `IssueThreadPresenter` for every tab, so a tab change is new
 * rows, not a new list. Comments end with the comment box (`composer`,
 * where new comments land), and a comment replied to has the reply box
 * under it. Without details, nothing.
 */
export function IssueThreadContainer({
  issueKey,
  panel,
  tab,
  focus,
  folds,
  eventMenu,
  renderAttachment,
  composer,
}: {
  issueKey: string;
  panel: IssuePanel;
  tab: ThreadTab;
  /** What the panel opened at (`threadFocus`); `marked`: shown highlighted. */
  focus: { comment: string | null; change: string | null; marked?: boolean };
  /** The threads shown whole. */
  folds: ReturnType<typeof useThreadEarlier>;
  eventMenu?: (event: InboxEvent) => MenuEntry[];
  renderAttachment: (near?: number) => RenderAttachment;
  /** The comment boxes; none while the thread can't be written to. */
  composer?: IssueComposer;
}) {
  const now = useNow();
  const activityMenu = useActivityMenu();
  const { keepDays, threadOldestFirst } = useStore('app.preferences');
  const { showsAll, earlier } = folds;
  const { comments, worklogs, listedWorklogs, activity, attachments } = panel;
  const { state, message, mine, issue } = panel;

  const reply = (id: string) =>
    void runCommand('comment.reply', { key: issueKey, id });
  const commentBox = (replyBox?: boolean) =>
    composer && (
      <IssueComposerContainer
        issueKey={issueKey}
        composer={composer}
        attachments={attachments}
        reply={replyBox}
      />
    );

  const commentRow = (comment: IssueComment, index: number): ThreadRow => ({
    id: comment.id,
    draw: (focused) => (
      <ActivityEntryContainer
        issueKey={issueKey}
        entry={{
          kind: 'comment',
          comment,
          mine: mine(comment),
          renderAttachment: renderAttachment(comment.createdAt),
          imageOf: richImageOf(attachments, comment.createdAt),
        }}
        now={now}
        unread={panel.commentIsNew(comment)}
        focused={focused}
        separated={index > 0}
        onReply={composer && (() => reply(comment.id))}
        reply={composer?.reply?.id === comment.id && commentBox(true)}
      />
    ),
    menu: (at) =>
      void activityMenu(
        issueKey,
        comment.id,
        mine(comment) ? ownCommentEntries(issueKey, comment.id) : [],
        at,
      ),
    reply: () => reply(comment.id),
    findText: () => commentFindText(comment, mine(comment)),
  });

  const eventRow = (event: InboxEvent, index: number): ThreadRow => {
    const commentId = commentIdOf(event);
    const comment = commentId
      ? comments.find((c) => c.id === commentId)
      : undefined;
    return {
      id: event.id,
      draw: (focused) => (
        <ActivityEntryContainer
          issueKey={issueKey}
          entry={{
            kind: 'event',
            event,
            issueType: issue?.type,
            comment,
            renderAttachment: comment && renderAttachment(comment.createdAt),
          }}
          now={now}
          unread={panel.eventIsNew(event)}
          extraMenu={eventMenu && (() => eventMenu(event))}
          focused={focused}
          separated={index > 0}
        />
      ),
      menu: (at) =>
        void activityMenu(issueKey, commentId, eventMenu?.(event), at),
      reply: commentId ? () => reply(commentId) : undefined,
    };
  };

  // The Assistant's suggestion of a field, or its acceptance.
  const assistantRow = (event: FieldAssistantEvent, index: number) => {
    const show = () =>
      void runCommand('issue.showSuggestion', {
        key: issueKey,
        field: event.field,
      });
    const extra = (): MenuEntry[] =>
      event.waiting
        ? [{ label: 'Show Suggestion', run: show }, { separator: true }]
        : [];
    return {
      id: event.id,
      activate: event.waiting ? show : undefined,
      draw: (focused: boolean) => (
        <ActivityEntryContainer
          issueKey={issueKey}
          entry={{ kind: 'assistant', event, me: panel.me, onShow: show }}
          now={now}
          unread={false}
          extraMenu={extra}
          focused={focused}
          separated={index > 0}
        />
      ),
      menu: (at) => void activityMenu(issueKey, null, extra(), at),
    } satisfies ThreadRow;
  };

  const activityRow = (item: ActivityItem, index: number): ThreadRow =>
    item.kind === 'event'
      ? eventRow(item.event, index)
      : assistantRow(item.event, index);

  const worklogRow = (worklog: IssueWorklog, index: number): ThreadRow => ({
    id: worklog.id,
    draw: (focused) => (
      <WorklogEntryContainer
        issueKey={issueKey}
        issueSummary={issue?.summary ?? issueKey}
        worklog={worklog}
        mine={mine(worklog)}
        focused={focused}
        separated={index > 0}
      />
    ),
  });

  const commentsThread = () => {
    const firstNew = comments.findIndex(panel.commentIsNew);
    const from = threadStart(
      comments.length,
      showsAll('comments'),
      firstNew,
      comments.findIndex((comment) => comment.id === focus.comment),
    );
    const newLine: ThreadRow | undefined =
      firstNew >= 0
        ? {
            id: 'new',
            draw: () => (
              <NewDivider count={comments.filter(panel.commentIsNew).length} />
            ),
          }
        : undefined;
    return {
      state,
      message,
      list: comments.length > 0 && (
        <ThreadListContainer
          label="Comments"
          rows={threadOrder(
            comments.slice(from),
            threadOldestFirst,
            panel.commentIsNew,
            commentRow,
            newLine,
          )}
          reveal={focus.comment}
          marked={focus.marked ? focus.comment : null}
          outerScroll
        />
      ),
      empty: 'No comments yet.',
      earlier: earlier('comments', from, 'comment'),
      composer: commentBox(),
    };
  };

  const worklogsThread = () => {
    const from = threadStart(listedWorklogs.length, showsAll('worklogs'));
    return {
      state,
      message,
      summary: worklogSummary(worklogs, mine),
      list: listedWorklogs.length > 0 && (
        <ThreadListContainer
          label="Worklogs"
          rows={threadOrder(
            listedWorklogs.slice(from),
            threadOldestFirst,
            () => false,
            worklogRow,
          )}
          outerScroll
        />
      ),
      empty: noWorklogsText(worklogs.length > 0),
      earlier: earlier('worklogs', from, 'worklog'),
    };
  };

  const activityThread = () => {
    const from = threadStart(
      activity.length,
      showsAll('activity'),
      activity.findIndex(panel.itemIsNew),
      activity.findIndex((item) => item.event.id === focus.change),
    );
    return {
      state: panel.loadingFirst ? ('loading' as const) : ('ready' as const),
      list: activity.length > 0 && (
        <ThreadListContainer
          label="Activity"
          rows={threadOrder(
            activity.slice(from),
            threadOldestFirst,
            panel.itemIsNew,
            activityRow,
          )}
          reveal={focus.change}
          outerScroll
        />
      ),
      empty: `No activity in the last ${keepDays} days.`,
      earlier: earlier('activity', from, 'change'),
    };
  };

  // Overlapping work: every list of issues' view, in the panel's scroll.
  const filesThread = () => {
    const commits = panel.sameFiles?.commits ?? [];
    return {
      state: 'ready' as const,
      summary:
        commits.length === 1
          ? `Issues in progress or done whose commits changed the files commit ${commits[0]} changes.`
          : `Issues in progress or done whose commits changed the files its ${commits.length} commits change.`,
      list: panel.sameFiles && panel.sameFiles.issues.length > 0 && (
        <OverlappingWorkContainer work={panel.sameFiles} />
      ),
      empty: 'No other work touches these files.',
    };
  };

  if (!panel.hasDetails) return null;
  const threads = {
    comments: commentsThread,
    activity: activityThread,
    worklogs: worklogsThread,
    files: filesThread,
  } satisfies Record<ThreadTab, unknown>;
  const thread = threads[tab]();
  return <IssueThreadPresenter {...thread} oldestFirst={threadOldestFirst} />;
}
