import { keyInText } from '../../shared/new-issue';
import { useCallback, useRef, useState, type ReactNode } from 'react';
import {
  attachmentUrl,
  copyableImage,
  findAttachment,
  isLocalAttachment,
  viewerKind,
} from '../../shared/attachments';
import type { InboxEvent, InboxIssue } from '../../shared/data/inbox';
import type { Attachment, IssueComment } from '../../shared/data/models';
import {
  NO_FIELD_ASSISTANT,
  type FieldAssistantEvent,
} from '../../shared/field-suggestions';
import { formatDuration } from '../../shared/calendar';
import { formatAge, formatBytes, plural } from '../../shared/format';
import { commentIdOf } from '../../shared/inbox-text';
import { bindingLabel } from '../../shared/keymap';
import { epicView, priorityLevel, statusView } from '../../shared/workflow';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import { useAttachFiles, useAttachToIssue } from '../data/useAttachFiles';
import { useMentions } from '../hooks/useMentions';
import { richImageOf } from '../view/richImages';
import { useIssueDetails } from '../data/useIssueDetails';
import { useIssueFieldAssistant } from '../data/useFieldAssistant';
import { useMutation } from '../data/useMutation';
import { ownCommentEntries, useActivityMenu } from '../hooks/useActivityMenu';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import { useContextMenu, type MenuEntry } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useIssueSeen } from '../hooks/useIssueSeen';
import { useNow } from '../hooks/useNow';
import { pickFiles } from '../hooks/pickFiles';
import { usePlatform } from '../hooks/usePlatform';
import { useResizableSize } from '../hooks/useResizableSize';
import { useTokenPx } from '../hooks/useTokenPx';
import { useStore } from '../hooks/useStore';
import { IssuePanelLayout } from '../layouts/IssuePanelLayout';
import {
  AttachmentRefPresenter,
  type AttachmentRefView,
} from '../presenters/AttachmentRefPresenter';
import { IssueAttachmentsPresenter } from '../presenters/IssueAttachmentsPresenter';
import { IssueRelatedContainer } from './IssueRelatedContainer';
import { openBlockers } from '../../shared/issue-relations';
import { IssueComposerPresenter } from '../presenters/IssueComposerPresenter';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import { IssueTitlePresenter } from '../presenters/IssueTitlePresenter';
import { syncMarkView } from '../view/syncStatus';
import {
  IssueTabsPresenter,
  type IssueTab,
} from '../presenters/IssueTabsPresenter';
import { IssueThreadPresenter } from '../presenters/IssueThreadPresenter';
import { SortDirectionPresenter } from '../presenters/SortDirectionPresenter';
import {
  GhostButton,
  NewDivider,
  RichTextEditor,
  Text,
  type PanelTab,
  type RichTextEditorHandle,
} from '../primitives';
import { ActivityEntryContainer } from './ActivityEntryContainer';
import { AttachmentViewerContainer } from './AttachmentViewerContainer';
import { ThreadListContainer, type ThreadRow } from './ThreadListContainer';
import { WorklogEntryContainer } from './WorklogEntryContainer';
import { IssueDescriptionContainer } from './IssueDescriptionContainer';

/** An Activity entry: a change from Jira's history, or the Assistant's work on a field. */
type ActivityItem =
  | { kind: 'event'; event: InboxEvent }
  | { kind: 'assistant'; event: FieldAssistantEvent };

/** Jira's history (oldest first) and the Assistant's entries (newest first), merged oldest first. */
function mergeActivity(
  history: InboxEvent[],
  assistant: FieldAssistantEvent[],
): ActivityItem[] {
  if (assistant.length === 0) {
    return history.map((event) => ({ kind: 'event', event }));
  }
  return [
    ...history.map((event): ActivityItem => ({ kind: 'event', event })),
    ...assistant.map((event): ActivityItem => ({ kind: 'assistant', event })),
  ].sort((a, b) => a.event.at - b.event.at);
}

/** Entries a long Comments or Activity tab shows before "Show earlier". */
const RECENT = 50;

/**
 * Which panel this is: Inbox's item, or any other issue (My work, an epic,
 * search results, the issue page).
 */
export type IssuePanelView = 'needs-me' | 'issue';

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

/** Images and videos the viewer shows; every other file opens in Jira. */
const viewable = (attachment: Attachment) => viewerKind(attachment) !== null;

interface IssuePanelContainerProps {
  view: IssuePanelView;
  /** The issue shown; none for items without one (a worklog check). */
  issueKey?: string;
  /** What the panel knows before the details load (the inbox item's issue). */
  issue?: InboxIssue;
  /** The header row, actions included. */
  header: ReactNode;
  /** Defaults to the issue's summary. */
  title?: string;
  /** Why Inbox shows it, and the item's own actions; above the description. */
  reason?: ReactNode;
  /** More entries atop an Activity change's menu (Inbox's). */
  eventMenu?: (event: InboxEvent) => MenuEntry[];
  /**
   * What put the item in Inbox: the panel opens at it, a comment on the
   * Comments tab, any other change on Activity.
   */
  focusEvent?: InboxEvent;
  /** The tab it opens on without a `focusEvent` (a signal no longer stored: Activity). */
  startTab?: IssueTab;
  /** The issue's own page (a tab): a wide centred column. */
  page?: boolean;
}

/** The comment an event is about (`c:<comment id>`), if any. */
const commentOf = (event: InboxEvent | undefined) =>
  event && (event.type === 'comment' || event.type === 'mention')
    ? commentIdOf(event)
    : null;

/**
 * One issue in the right panel: title, labels, why Inbox shows it, the
 * description, then tabs for the comment thread and the activity, over a
 * composer. Without an issue (a worklog check), just the title and the reason.
 */
export function IssuePanelContainer(props: IssuePanelContainerProps) {
  const { issueKey, header, title, reason } = props;
  if (!issueKey) {
    return (
      <IssuePanelLayout
        header={header}
        title={
          <Text variant="subtitle" as="h2">
            {title ?? ''}
          </Text>
        }
        body={reason ?? null}
      />
    );
  }
  return <IssueWithDetails {...props} issueKey={issueKey} />;
}

/** The panel for a known issue. Leaving it marks it seen, so its New markers hold while it's open. */
function IssueWithDetails({
  view,
  issueKey,
  issue: known,
  header,
  title,
  reason,
  eventMenu,
  focusEvent,
  startTab,
  page,
}: IssuePanelContainerProps & { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  const now = useNow();
  const linkFor = useIssueLinks();
  const activityMenu = useActivityMenu();
  const openMenu = useContextMenu();
  const attachToIssue = useAttachToIssue();
  const { platform, shortcutFor } = usePlatform();
  const connection = useStore('jira.connection');
  const { keepDays, threadOldestFirst, worklogsMineOnly } =
    useStore('app.preferences');
  const myId =
    connection?.status === 'connected' ? connection.account.id : undefined;
  // Long threads show the newest entries; `issue:tab` keys the ones expanded.
  const [shownAll, setShownAll] = useState<Set<string>>(() => new Set());
  // An issue opens at the top, on Comments; a Inbox item at what put it
  // there, once that has drawn (scrolled only if it's out of view).
  const focusComment = commentOf(focusEvent);
  const focusChange = focusEvent && !focusComment ? focusEvent.id : null;
  const [tab, setTab] = useState<IssueTab>(
    focusChange
      ? 'activity'
      : focusComment
        ? 'comments'
        : (startTab ?? 'comments'),
  );

  // The comment being written (rich text): kept per issue while shown.
  const [draft, setDraft] = useState<{ key: string; doc: RichNode } | null>(
    null,
  );
  const draftAdf = draft?.key === issueKey ? editorToAdf(draft.doc) : null;
  const composer = useRef<RichTextEditorHandle>(null);
  const composerInput = useRef<HTMLDivElement>(null);
  // Whom the empty composer replies to (`comment.reply`).
  const [replyTo, setReplyTo] = useState<{
    key: string;
    /** "Ana", "your comment". */
    to: string;
    /** Who gets mentioned: nobody for your own comment. */
    author?: { id: string; name: string };
  } | null>(null);
  const replying = replyTo?.key === issueKey ? replyTo : null;
  // Grows with its text until dragged; then that height, in every panel.
  const composerHeight = useResizableSize({
    key: 'relay.composerHeight',
    fallback: null,
    measure: () => composerInput.current?.offsetHeight ?? 0,
    min: useTokenPx('--composer-input-h'),
    max: useTokenPx('--composer-input-resize-max-h'),
    edge: 'top',
  });
  const mentions = useMentions();
  const attachFiles = useAttachFiles(issueKey);
  const addComment = useMutation('issueCommentAdd');
  const sendComment = () => {
    if (!draftAdf || isEmptyAdf(draftAdf)) return;
    setDraft(null);
    composer.current?.setContent(adfToEditor(null));
    void addComment.run({ key: issueKey, body: draftAdf });
  };
  // The title, edited in place.
  const setField = useMutation('issueSetField');
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  useCommandHandler('issue.rename', ({ key }) => {
    if (key === issueKey) setEditingTitle(true);
  });
  useCommandHandler('issue.comment', ({ key }) => {
    if (key === issueKey) composer.current?.focus();
  });
  // Into the text, as a pasted file; `issue.attachFile` is the issue's own.
  useCommandHandler('comment.attachFile', ({ key }) => {
    if (key !== issueKey) return;
    void pickFiles()
      .then(attachFiles)
      .then((nodes) => {
        if (nodes.length > 0) composer.current?.insertNodes(nodes);
      });
  });

  const data = details.data ?? undefined;
  // Comments and changes after this are new; null: nothing is. Leaving the
  // issue marks it seen.
  const seenAt = useIssueSeen(issueKey, data?.seenAt ?? null);
  const issue = data?.issue ?? known;
  // Not stored locally: no description or thread to show.
  const hasDetails = !(details.status === 'ready' && !data);
  const fetched = data?.detailsSyncedAt != null;
  const loading = details.status === 'loading' || details.refreshing;
  const state = fetched ? 'ready' : loading ? 'loading' : 'unavailable';
  const message = details.error
    ? `Couldn’t load it from Jira: ${details.error}`
    : 'Loads from Jira once it’s reachable.';

  const isMine = (comment: IssueComment) =>
    !!myId && comment.author?.id === myId;
  const commentIsNew = (comment: IssueComment) =>
    seenAt !== null && !isMine(comment) && comment.createdAt > seenAt;
  const eventIsNew = (event: InboxEvent) =>
    seenAt !== null && !event.self && event.at > seenAt;
  const itemIsNew = (item: ActivityItem) =>
    item.kind === 'event' && eventIsNew(item.event);

  const comments = fetched && data ? data.comments : [];
  const worklogs = fetched && data ? data.worklogs : [];
  const isMyWorklog = (worklog: (typeof worklogs)[number]) =>
    !!myId && worklog.author?.id === myId;
  // Only mine (preference `worklogsMineOnly`); the total counts everyone's.
  const listedWorklogs = worklogsMineOnly
    ? worklogs.filter(isMyWorklog)
    : worklogs;
  // Jira's history and the Assistant's work on the fields, oldest first.
  const fieldAssistant =
    useIssueFieldAssistant(issueKey).data ?? NO_FIELD_ASSISTANT;
  const activity = mergeActivity(data?.activity ?? [], fieldAssistant.events);
  const me =
    connection?.status === 'connected' ? connection.account : undefined;
  const firstNew = comments.findIndex(commentIsNew);
  const firstNewEvent = activity.findIndex(itemIsNew);
  const newCount = comments.filter(commentIsNew).length;

  // Attachments: images and videos open in the viewer, other files in Jira.
  const attachments = fetched && data ? data.attachments : [];
  const viewerItems = attachments.filter(viewable);
  const [viewing, setViewing] = useState<string | null>(null);
  const closeViewer = useCallback(() => setViewing(null), []);

  const openAttachment = (attachment: Attachment) => {
    if (viewable(attachment)) setViewing(attachment.id);
    else void runCommand('attachments.openInJira', { id: attachment.id });
  };
  /** What a click on a file does: view it, play it, or open it in Jira. */
  const attachmentAction = (attachment: Attachment) => {
    const kind = viewerKind(attachment);
    return kind === 'video'
      ? 'Play'
      : kind === 'image'
        ? 'View'
        : isLocalAttachment(attachment.id)
          ? 'Not in Jira yet'
          : 'Open in Jira';
  };
  /** A file's menu: its header, what a click does, Copy Image for an image. */
  const attachmentEntries = (attachment: Attachment): MenuEntry[] => [
    { header: attachment.filename },
    {
      label: attachmentAction(attachment),
      run: () => openAttachment(attachment),
    },
    ...(copyableImage(attachment)
      ? [
          {
            label: 'Copy Image',
            run: () =>
              void runCommand('attachments.copyImage', { id: attachment.id }),
          },
        ]
      : []),
  ];
  /** Draws the files a description or comment (posted at `near`) embeds. */
  const attachmentRenderer =
    (near?: number) => (name: string, block: boolean) => {
      const found = findAttachment(attachments, name, near);
      const kind = found && viewerKind(found);
      const view: AttachmentRefView = !found
        ? { kind: 'missing', name }
        : kind === 'image'
          ? {
              kind: 'image',
              name: found.filename,
              src: attachmentUrl(found.id, 'thumb'),
              block,
            }
          : kind === 'video'
            ? {
                kind: 'video',
                name: found.filename,
                poster: attachmentUrl(found.id, 'thumb'),
                block,
              }
            : { kind: 'file', name: found.filename };
      return (
        <AttachmentRefPresenter
          view={view}
          onOpen={() => found && openAttachment(found)}
          onMenu={(at) => found && void openMenu(attachmentEntries(found), at)}
        />
      );
    };

  // Threads are virtual lists in the panel's scroll; entries after the
  // first carry a hairline.
  const commentRow = (comment: IssueComment, index: number): ThreadRow => ({
    id: comment.id,
    draw: (focused) => (
      <ActivityEntryContainer
        issueKey={issueKey}
        entry={{
          kind: 'comment',
          comment,
          mine: isMine(comment),
          renderAttachment: attachmentRenderer(comment.createdAt),
          imageOf: richImageOf(attachments, comment.createdAt),
        }}
        now={now}
        unread={commentIsNew(comment)}
        focused={focused}
        separated={index > 0}
      />
    ),
    menu: (at) =>
      void activityMenu(
        issueKey,
        comment.id,
        isMine(comment) ? ownCommentEntries(issueKey, comment.id) : [],
        at,
      ),
    reply: () =>
      void runCommand('comment.reply', { key: issueKey, id: comment.id }),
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
            renderAttachment: comment && attachmentRenderer(comment.createdAt),
          }}
          now={now}
          unread={eventIsNew(event)}
          extraMenu={eventMenu && (() => eventMenu(event))}
          focused={focused}
          separated={index > 0}
        />
      ),
      menu: (at) =>
        void activityMenu(issueKey, commentId, eventMenu?.(event), at),
      reply: commentId
        ? () =>
            void runCommand('comment.reply', { key: issueKey, id: commentId })
        : undefined,
    };
  };

  // The Assistant's suggestion of a field, or its acceptance.
  const activityRow = (item: ActivityItem, index: number): ThreadRow => {
    if (item.kind === 'event') return eventRow(item.event, index);
    const { event } = item;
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
      draw: (focused) => (
        <ActivityEntryContainer
          issueKey={issueKey}
          entry={{ kind: 'assistant', event, me, onShow: show }}
          now={now}
          unread={false}
          extraMenu={extra}
          focused={focused}
          separated={index > 0}
        />
      ),
      menu: (at) => void activityMenu(issueKey, null, extra(), at),
    };
  };

  const tabs: PanelTab<IssueTab>[] = [];
  if (hasDetails) {
    tabs.push(
      {
        value: 'comments',
        label: 'Comments',
        count: fetched ? comments.length : undefined,
      },
      {
        value: 'activity',
        label: 'Activity',
        count: activity.length,
        dot: activity.some(itemIsNew),
      },
      {
        value: 'worklogs',
        label: 'Worklogs',
        count: fetched ? listedWorklogs.length : undefined,
      },
    );
  }
  const shown = tabs.some((t) => t.value === tab)
    ? tab
    : (tabs[0]?.value ?? 'comments');

  /**
   * Where a long thread starts: the newest RECENT entries, reaching back to
   * the first new one (and the one the item is about) so they're shown.
   * Threads show newest first, as Jira does, unless `threadOldestFirst`.
   */
  const startOf = (which: IssueTab, length: number, ...keep: number[]) => {
    if (length <= RECENT || shownAll.has(`${issueKey}:${which}`)) return 0;
    return Math.min(length - RECENT, ...keep.filter((index) => index >= 0));
  };
  const earlier = (which: IssueTab, hidden: number, noun: string) =>
    hidden > 0
      ? {
          label: `Show ${plural(hidden, `earlier ${noun}`)}`,
          onShow: () =>
            setShownAll((all) => new Set(all).add(`${issueKey}:${which}`)),
        }
      : undefined;

  /** A thread's shown entries in the chosen order, the New line before the first new one. */
  const ordered = <T,>(
    entries: T[],
    isNew: (entry: T) => boolean,
    row: (entry: T, index: number) => ThreadRow,
    newLine?: ThreadRow,
  ): ThreadRow[] => {
    const inOrder = threadOldestFirst ? entries : [...entries].reverse();
    const rows = inOrder.map(row);
    if (!newLine) return rows;
    // Newest first, the new ones are on top; oldest first, they end the list.
    const at = threadOldestFirst ? inOrder.findIndex(isNew) : 0;
    return at < 0 ? rows : [...rows.slice(0, at), newLine, ...rows.slice(at)];
  };

  let body: ReactNode;
  if (!hasDetails) {
    body = null;
  } else if (shown === 'comments') {
    const from = startOf(
      'comments',
      comments.length,
      firstNew,
      comments.findIndex((comment) => comment.id === focusComment),
    );
    const rows = ordered(
      comments.slice(from),
      commentIsNew,
      commentRow,
      firstNew >= 0
        ? { id: 'new', draw: () => <NewDivider count={newCount} /> }
        : undefined,
    );
    const thread = (
      <IssueThreadPresenter
        state={state}
        message={message}
        list={
          comments.length > 0 && (
            <ThreadListContainer
              label="Comments"
              rows={rows}
              reveal={focusComment}
              outerScroll
            />
          )
        }
        empty="No comments yet."
        earlier={earlier('comments', from, 'comment')}
        oldestFirst={threadOldestFirst}
      />
    );
    body = thread;
  } else if (shown === 'worklogs') {
    const from = startOf('worklogs', listedWorklogs.length);
    const total = worklogs.reduce((sum, w) => sum + w.seconds, 0);
    const yours = worklogs
      .filter(isMyWorklog)
      .reduce((sum, w) => sum + w.seconds, 0);
    body = (
      <IssueThreadPresenter
        state={state}
        message={message}
        summary={
          worklogs.length > 0
            ? `${formatDuration(total)} logged${yours && yours !== total ? ` · ${formatDuration(yours)} by you` : ''}`
            : undefined
        }
        list={
          listedWorklogs.length > 0 && (
            <ThreadListContainer
              label="Worklogs"
              rows={ordered(
                listedWorklogs.slice(from),
                () => false,
                (worklog, index): ThreadRow => ({
                  id: worklog.id,
                  draw: (focused) => (
                    <WorklogEntryContainer
                      issueKey={issueKey}
                      issueSummary={issue?.summary ?? issueKey}
                      worklog={worklog}
                      mine={isMyWorklog(worklog)}
                      focused={focused}
                      separated={index > 0}
                    />
                  ),
                }),
              )}
              outerScroll
            />
          )
        }
        empty={
          worklogs.length > 0
            ? 'You haven’t logged time here.'
            : 'No time logged yet.'
        }
        earlier={earlier('worklogs', from, 'worklog')}
        oldestFirst={threadOldestFirst}
      />
    );
  } else {
    const from = startOf(
      'activity',
      activity.length,
      firstNewEvent,
      activity.findIndex((item) => item.event.id === focusChange),
    );
    body = (
      <IssueThreadPresenter
        state={details.status === 'loading' ? 'loading' : 'ready'}
        list={
          activity.length > 0 && (
            <ThreadListContainer
              label="Activity"
              rows={ordered(activity.slice(from), itemIsNew, activityRow)}
              reveal={focusChange}
              outerScroll
            />
          )
        }
        empty={`No activity in the last ${keepDays} days.`}
        earlier={earlier('activity', from, 'change')}
        oldestFirst={threadOldestFirst}
      />
    );
  }

  // "Reply to Ana…": the last person besides you to comment.
  const lastOther = [...comments].reverse().find((c) => !isMine(c));
  const placeholder = replying
    ? `Replying to ${replying.to}…`
    : view === 'needs-me' && lastOther?.author
      ? `Reply to ${lastOther.author.name.split(/\s+/)[0]}…`
      : `Comment on ${keyInText(issueKey)}…`;

  // Jira's API has no threads, so a reply is a comment that mentions the
  // person: the composer gets it, the rest is any comment. An empty box
  // says who it answers and takes the mention with the first thing typed.
  // Without an id, the comment Inbox opened at, else the last one by someone
  // else.
  useCommandHandler(
    'comment.reply',
    ({ key, id }) => {
      if (key !== issueKey) return;
      const wanted = id ?? focusComment;
      const comment = wanted
        ? comments.find((c) => c.id === wanted)
        : lastOther;
      const mine = !!comment && isMine(comment);
      const author = mine ? undefined : comment?.author;
      const written = !!draftAdf && !isEmptyAdf(draftAdf);
      if (author && written) {
        composer.current?.mention(author);
        return;
      }
      const to = mine
        ? 'your comment'
        : (author?.name.split(/\s+/)[0] ?? 'this comment');
      setReplyTo(comment && !written ? { key, to, author } : null);
      composer.current?.focus();
    },
    comments.length > 0,
  );

  const epic = issue?.epic;
  // What blocks it and isn't done: the chip opens the first.
  const blockers = data ? openBlockers(data.related) : [];
  return (
    <IssuePanelLayout
      page={page}
      header={header}
      title={
        <IssueTitlePresenter
          text={title ?? titleDraft ?? issue?.summary ?? issueKey ?? ''}
          page={page}
          // Inbox titles some items its own way; those aren't the summary.
          editable={!title && !!data}
          mark={syncMarkView('title', data?.pending.fields.summary)}
          editing={editingTitle}
          onEdit={() => setEditingTitle(true)}
          onChange={setTitleDraft}
          onCommit={() => {
            const next = titleDraft?.trim();
            setTitleDraft(null);
            setEditingTitle(false);
            if (next && next !== issue?.summary) {
              void setField.run({
                key: issueKey,
                field: 'summary',
                value: next,
              });
            }
          }}
          onCancel={() => {
            setTitleDraft(null);
            setEditingTitle(false);
          }}
        />
      }
      labels={
        issue && (
          <IssueLabelsPresenter
            status={statusView(issue.status)}
            assignee={data?.assignee}
            priority={
              data?.priority
                ? { name: data.priority, level: priorityLevel(data.priority) }
                : undefined
            }
            epic={epic ? epicView(epic) : undefined}
            sprint={data?.sprint}
            blockedBy={
              blockers[0] && {
                key: blockers[0].key,
                more: blockers.length - 1,
                title: `Blocked by ${blockers
                  .map((item) => `${item.key} ${item.summary}`.trim())
                  .join(', ')}`,
              }
            }
            onBlockedBy={
              blockers[0] &&
              (() => void runCommand('issue.open', { key: blockers[0].key }))
            }
            onStatus={
              data
                ? () => void runCommand('issue.changeStatus', { key: issueKey })
                : undefined
            }
            onAssignee={
              data
                ? () =>
                    void runCommand('issue.changeAssignee', { key: issueKey })
                : undefined
            }
            onPriority={
              data && data.priorityChoices.length > 0
                ? () =>
                    void runCommand('issue.changePriority', { key: issueKey })
                : undefined
            }
            onEpic={
              data && data.epicChoices.length > 0
                ? () => void runCommand('issue.changeEpic', { key: issueKey })
                : undefined
            }
            onSprint={
              data?.canSprint
                ? () => void runCommand('issue.changeSprint', { key: issueKey })
                : undefined
            }
            onLink={
              data
                ? () => void runCommand('issue.addRelation', { key: issueKey })
                : undefined
            }
            onMore={
              data
                ? () => void runCommand('issue.showFields', { key: issueKey })
                : undefined
            }
            sprintSync={syncMarkView('sprint', data?.pending.fields.sprint)}
            prioritySync={syncMarkView(
              'priority',
              data?.pending.fields.priority,
            )}
            epicSync={syncMarkView('epic', data?.pending.fields.epic)}
            statusSync={syncMarkView('status', data?.pending.status)}
            assigneeSync={syncMarkView('assignee', data?.pending.assignee)}
          />
        )
      }
      reason={reason}
      description={
        hasDetails && (
          // The description, and the issue's rich-text fields under it.
          <IssueDescriptionContainer
            issueKey={issueKey}
            state={state}
            message={message}
            linkFor={linkFor}
            onOpenUrl={openUrl}
            renderAttachment={attachmentRenderer()}
          />
        )
      }
      // Files dropped on the issue (not into its text) are attached to it.
      onDropFiles={
        data ? (files) => void attachToIssue(issueKey, files) : undefined
      }
      // On the page the rail has it.
      related={
        !page &&
        data && (
          <IssueRelatedContainer
            issueKey={issueKey}
            related={data.related}
            panel
          />
        )
      }
      attachments={
        attachments.length > 0 && (
          <IssueAttachmentsPresenter
            items={attachments.map((attachment) => {
              const kind = viewerKind(attachment);
              return {
                id: attachment.id,
                name: attachment.filename,
                meta: `${formatBytes(attachment.size)} · ${formatAge(attachment.createdAt, now)}`,
                thumbnail: kind
                  ? attachmentUrl(attachment.id, 'thumb')
                  : undefined,
                video: kind === 'video',
                action: attachmentAction(attachment),
              };
            })}
            onOpen={(id) => {
              const attachment = attachments.find((a) => a.id === id);
              if (attachment) openAttachment(attachment);
            }}
            onMenu={(id, at) => {
              const attachment = attachments.find((a) => a.id === id);
              if (!attachment) return;
              void openMenu(
                [
                  ...attachmentEntries(attachment),
                  { separator: true },
                  {
                    label: 'Remove file',
                    run: () =>
                      void runCommand('issue.removeAttachment', {
                        key: issueKey,
                        id,
                      }),
                  },
                ],
                at,
              );
            }}
          />
        )
      }
      tabs={
        tabs.length > 0 && (
          <IssueTabsPresenter
            tabs={tabs}
            value={shown}
            page={page}
            onChange={setTab}
            end={
              <>
                {shown === 'worklogs' && (
                  <GhostButton
                    icon="person"
                    label="Only my worklogs"
                    iconOnly
                    pressed={worklogsMineOnly}
                    shortcut={shortcutFor('issue.toggleOwnWorklogs')}
                    onClick={() =>
                      void runCommand('issue.toggleOwnWorklogs', undefined)
                    }
                  />
                )}
                <SortDirectionPresenter
                  ordering="Date"
                  direction={threadOldestFirst ? 'asc' : 'desc'}
                  shortcut={shortcutFor('issue.toggleThreadOrder')}
                  onToggle={() =>
                    void runCommand('issue.toggleThreadOrder', undefined)
                  }
                />
              </>
            }
          />
        )
      }
      body={body}
      composer={
        // Under a thread only: not while it loads, can't load or isn't stored.
        fetched && (
          <IssueComposerPresenter
            shortcut={bindingLabel('Mod+Enter', platform)}
            editor={
              <RichTextEditor
                key={issueKey}
                label="Comment"
                variant="composer"
                initial={
                  draft?.key === issueKey ? draft.doc : adfToEditor(null)
                }
                placeholder={placeholder}
                editorRef={composer}
                onChange={(doc) => {
                  setDraft({ key: issueKey, doc });
                  if (replying && !isEmptyAdf(editorToAdf(doc))) {
                    setReplyTo(null);
                    if (replying.author) {
                      composer.current?.mention(replying.author, true);
                    }
                  }
                }}
                onSubmit={sendComment}
                onCancel={replying ? () => setReplyTo(null) : undefined}
                {...mentions}
                onFiles={attachFiles}
                imageOf={richImageOf(attachments)}
              />
            }
            empty={!draftAdf || isEmptyAdf(draftAdf)}
            onComment={sendComment}
            onAttach={() =>
              void runCommand('comment.attachFile', { key: issueKey })
            }
            attachShortcut={shortcutFor('comment.attachFile')}
            resize={composerHeight.handle}
            inputHeight={composerHeight.size}
            inputRef={composerInput}
          />
        )
      }
      viewer={
        viewing && (
          <AttachmentViewerContainer
            items={viewerItems}
            startId={viewing}
            onClose={closeViewer}
          />
        )
      }
    />
  );
}
