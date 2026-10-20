import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { latestRunFor } from '../../shared/assistant';
import {
  attachmentUrl,
  findAttachment,
  viewerKind,
} from '../../shared/attachments';
import type { InboxEvent, InboxIssue } from '../../shared/data/inbox';
import type { Attachment, IssueComment } from '../../shared/data/models';
import { formatDuration } from '../../shared/calendar';
import { formatAge, formatBytes, plural } from '../../shared/format';
import { commentIdOf } from '../../shared/inbox-text';
import { bindingLabel } from '../../shared/keymap';
import { epicView, priorityLevel, statusView } from '../../shared/workflow';
import { markdownAdf } from '../../shared/markdown-adf';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import { useAttachFiles } from '../data/useAttachFiles';
import { useMentions } from '../hooks/useMentions';
import { richImageOf } from '../view/richImages';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { useActivityMenu } from '../hooks/useActivityMenu';
import { useAssistantDraftCommands } from '../hooks/useAssistantDraftCommands';
import { runCommand, useCommandHandler } from '../hooks/useCommands';
import type { MenuEntry } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useIssueSeen } from '../hooks/useIssueSeen';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { IssuePanelLayout } from '../layouts/IssuePanelLayout';
import {
  AttachmentRefPresenter,
  type AttachmentRefView,
} from '../presenters/AttachmentRefPresenter';
import { IssueAttachmentsPresenter } from '../presenters/IssueAttachmentsPresenter';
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
  NewDivider,
  RichTextEditor,
  Text,
  type PanelTab,
  type RichTextEditorHandle,
} from '../primitives';
import { ActivityEntryContainer } from './ActivityEntryContainer';
import { MessagePresenter } from '../presenters/MessagePresenter';
import { AssistantDraftContainer } from './AssistantDraftContainer';
import { AttachmentViewerContainer } from './AttachmentViewerContainer';
import { ThreadListContainer, type ThreadRow } from './ThreadListContainer';
import { WorklogEntryContainer } from './WorklogEntryContainer';
import { IssueDescriptionPresenter } from '../presenters/IssueDescriptionPresenter';

/** Entries a long Comments or Activity tab shows before "Show earlier". */
const RECENT = 50;

/**
 * Which panel this is: Inbox's item, or any other issue (My work, an epic,
 * search results, the issue page).
 */
export type IssuePanelView = 'needs-me' | 'issue';

const SNOOZE = 'Snooze…';

// The composer's own buttons; status and time live in the labels and the
// header, so only Inbox's Snooze is here.
const COMPOSER_ACTIONS: Record<
  IssuePanelView,
  { label: string; disabledReason?: string }[]
> = {
  'needs-me': [{ label: SNOOZE }],
  issue: [],
};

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
  page,
}: IssuePanelContainerProps & { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  const now = useNow();
  const linkFor = useIssueLinks();
  const activityMenu = useActivityMenu();
  const { platform, shortcutFor } = usePlatform();
  const connection = useStore('jira.connection');
  const { keepDays, threadOldestFirst } = useStore('app.preferences');
  const myId =
    connection?.status === 'connected' ? connection.account.id : undefined;
  // Long threads show the newest entries; `issue:tab` keys the ones expanded.
  const [shownAll, setShownAll] = useState<Set<string>>(() => new Set());
  // An issue opens at the top, on Comments; a Inbox item at what put it
  // there, once that has drawn (scrolled only if it's out of view).
  const focusComment = commentOf(focusEvent);
  const focusChange = focusEvent && !focusComment ? focusEvent.id : null;
  const [tab, setTab] = useState<IssueTab>(
    focusChange ? 'activity' : 'comments',
  );

  // The comment being written (rich text): kept per issue while shown.
  const [draft, setDraft] = useState<{ key: string; doc: RichNode } | null>(
    null,
  );
  const draftAdf = draft?.key === issueKey ? editorToAdf(draft.doc) : null;
  const composer = useRef<RichTextEditorHandle>(null);
  const mentions = useMentions();
  const attachFiles = useAttachFiles(issueKey);
  const addComment = useMutation('issueCommentAdd');
  const sendComment = () => {
    if (!draftAdf || isEmptyAdf(draftAdf)) return;
    setDraft(null);
    composer.current?.setContent(adfToEditor(null));
    void addComment.run({ key: issueKey, body: draftAdf });
  };
  // The title, edited in place; the description, while it's being edited.
  const setField = useMutation('issueSetField');
  const [titleDraft, setTitleDraft] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState(false);
  const [descriptionDraft, setDescriptionDraft] = useState<RichNode | null>(
    null,
  );
  useCommandHandler('issue.rename', ({ key }) => {
    if (key === issueKey) setEditingTitle(true);
  });
  useCommandHandler('issue.editDescription', ({ key }) => {
    if (key !== issueKey) return;
    const data = details.data;
    // Jira's own rich text; one read before it was kept, from its Markdown.
    setDescriptionDraft(
      adfToEditor(
        data?.descriptionAdf ??
          (data?.description ? markdownAdf(data.description) : null),
      ),
    );
  });
  // Unchanged text changes nothing (the mutation checks against Jira's).
  const saveDescription = () => {
    if (!descriptionDraft) return;
    const adf = editorToAdf(descriptionDraft);
    setDescriptionDraft(null);
    void setField.run({
      key: issueKey,
      field: 'description',
      value: isEmptyAdf(adf) ? null : adf,
    });
  };
  useCommandHandler('issue.comment', ({ key }) => {
    if (key === issueKey) composer.current?.focus();
  });

  // The Assistant's newest run for it, on its own tab, which a new run
  // brings forward. Another issue shown in this panel isn't
  // a new run: its run is only noted.
  const run = latestRunFor(useStore('assistant.runs'), issueKey);
  const runId = run?.id;
  const shownRun = useRef({ issueKey, runId });
  useEffect(() => {
    const seen = shownRun.current;
    if (runId && seen.issueKey === issueKey && runId !== seen.runId) {
      setTab('assistant');
    }
    shownRun.current = { issueKey, runId };
  }, [issueKey, runId]);

  const data = details.data ?? undefined;
  // Comments and changes after this are new; null: nothing is. Leaving the
  // issue marks it seen.
  const seenAt = useIssueSeen(issueKey, data?.seenAt ?? null);
  const issue = data?.issue ?? known;
  // Not stored locally: no description or thread to show.
  const hasDetails = !(details.status === 'ready' && !data);
  const fetched = data?.detailsSyncedAt != null;
  // A draft into the composer, to edit before sending: once it has loaded.
  const editDraft = fetched
    ? (doc: RichNode) => {
        setDraft({ key: issueKey, doc });
        setTab('comments');
        composer.current?.setContent(doc);
        composer.current?.focus();
      }
    : undefined;
  useAssistantDraftCommands(issueKey, run, editDraft);
  const waiting = details.status === 'loading' || details.refreshing;
  const state = fetched ? 'ready' : waiting ? 'loading' : 'unavailable';
  const message = details.error
    ? `Couldn’t load it from Jira: ${details.error}`
    : 'Loads from Jira once it’s reachable.';

  const isMine = (comment: IssueComment) =>
    !!myId && comment.author?.id === myId;
  const commentIsNew = (comment: IssueComment) =>
    seenAt !== null && !isMine(comment) && comment.createdAt > seenAt;
  const eventIsNew = (event: InboxEvent) =>
    seenAt !== null && !event.self && event.at > seenAt;

  const comments = fetched && data ? data.comments : [];
  const worklogs = fetched && data ? data.worklogs : [];
  const activity = data?.activity ?? [];
  const firstNew = comments.findIndex(commentIsNew);
  const firstNewEvent = activity.findIndex(eventIsNew);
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
    menu: (at) => void activityMenu(issueKey, comment.id, [], at),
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
        dot: activity.some(eventIsNew),
      },
      {
        value: 'worklogs',
        label: 'Worklogs',
        count: fetched ? worklogs.length : undefined,
      },
      {
        value: 'assistant',
        label: 'Assistant',
        // Working on a draft for it.
        dot: run?.state === 'running',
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
  } else if (shown === 'assistant') {
    body = run ? (
      <AssistantDraftContainer
        issueKey={issueKey}
        run={run}
        canEdit={!!editDraft}
      />
    ) : (
      <MessagePresenter
        title="No draft yet"
        detail="The Assistant reads this issue and its linked code, then drafts for you to review. Nothing reaches Jira until you post it."
        action={{
          label: 'Draft test instructions',
          onClick: () =>
            void runCommand('issue.draftTestInstructions', { key: issueKey }),
        }}
      />
    );
  } else if (shown === 'worklogs') {
    const from = startOf('worklogs', worklogs.length);
    const total = worklogs.reduce((sum, w) => sum + w.seconds, 0);
    const yours = worklogs
      .filter((w) => !!myId && w.author?.id === myId)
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
          worklogs.length > 0 && (
            <ThreadListContainer
              label="Worklogs"
              rows={ordered(
                worklogs.slice(from),
                () => false,
                (worklog, index): ThreadRow => ({
                  id: worklog.id,
                  draw: (focused) => (
                    <WorklogEntryContainer
                      issueKey={issueKey}
                      issueSummary={issue?.summary ?? issueKey}
                      worklog={worklog}
                      mine={!!myId && worklog.author?.id === myId}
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
        empty="No time logged yet."
        earlier={earlier('worklogs', from, 'worklog')}
        oldestFirst={threadOldestFirst}
      />
    );
  } else {
    const from = startOf(
      'activity',
      activity.length,
      firstNewEvent,
      activity.findIndex((event) => event.id === focusChange),
    );
    body = (
      <IssueThreadPresenter
        state={details.status === 'loading' ? 'loading' : 'ready'}
        list={
          activity.length > 0 && (
            <ThreadListContainer
              label="Activity"
              rows={ordered(activity.slice(from), eventIsNew, eventRow)}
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
  const placeholder =
    view === 'needs-me' && lastOther?.author
      ? `Reply to ${lastOther.author.name.split(/\s+/)[0]}…`
      : `Comment on ${issueKey}…`;

  const epic = issue?.epic;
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
          <IssueDescriptionPresenter
            state={state}
            message={message}
            text={data?.description ?? ''}
            adf={data?.descriptionAdf}
            linkFor={linkFor}
            onOpenUrl={openUrl}
            renderAttachment={attachmentRenderer()}
            onEdit={
              fetched
                ? () =>
                    void runCommand('issue.editDescription', { key: issueKey })
                : undefined
            }
            mark={syncMarkView('description', data?.pending.fields.description)}
            editing={
              descriptionDraft === null
                ? undefined
                : {
                    editor: (
                      <RichTextEditor
                        label="Description"
                        initial={descriptionDraft}
                        placeholder="Describe the issue. Type @ to mention someone."
                        autoFocus
                        onChange={setDescriptionDraft}
                        onSubmit={saveDescription}
                        onCancel={() => setDescriptionDraft(null)}
                        {...mentions}
                        onFiles={attachFiles}
                        imageOf={richImageOf(attachments)}
                      />
                    ),
                    saveShortcut: bindingLabel('Mod+Enter', platform),
                    onSave: saveDescription,
                    onCancel: () => setDescriptionDraft(null),
                  }
            }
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
                action:
                  kind === 'video'
                    ? 'Play'
                    : kind === 'image'
                      ? 'View'
                      : 'Open in Jira',
              };
            })}
            onOpen={(id) => {
              const attachment = attachments.find((a) => a.id === id);
              if (attachment) openAttachment(attachment);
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
              <SortDirectionPresenter
                ordering="Date"
                direction={threadOldestFirst ? 'asc' : 'desc'}
                shortcut={shortcutFor('issue.toggleThreadOrder')}
                onToggle={() =>
                  void runCommand('issue.toggleThreadOrder', undefined)
                }
              />
            }
          />
        )
      }
      body={body}
      composer={
        // Under a thread only: not while it loads, can't load or isn't stored.
        fetched && (
          <IssueComposerPresenter
            actions={COMPOSER_ACTIONS[view]}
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
                onChange={(doc) => setDraft({ key: issueKey, doc })}
                onSubmit={sendComment}
                {...mentions}
                onFiles={attachFiles}
                imageOf={richImageOf(attachments)}
              />
            }
            empty={!draftAdf || isEmptyAdf(draftAdf)}
            onComment={sendComment}
            onAction={(label) => {
              if (label === SNOOZE) void runCommand('inbox.snooze', undefined);
            }}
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
