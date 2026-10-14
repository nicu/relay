import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  attachmentUrl,
  findAttachment,
  viewerKind,
} from '../../shared/attachments';
import type { InboxEvent, InboxIssue } from '../../shared/data/inbox';
import type { Attachment, IssueComment } from '../../shared/data/models';
import { formatAge, formatBytes, plural } from '../../shared/format';
import { commentIdOf } from '../../shared/inbox-text';
import { bindingLabel } from '../../shared/keymap';
import { epicView, priorityLevel, statusView } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { runCommand } from '../hooks/useCommands';
import type { MenuEntry } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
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
import {
  IssueTabsPresenter,
  type IssueTab,
} from '../presenters/IssueTabsPresenter';
import { IssueThreadPresenter } from '../presenters/IssueThreadPresenter';
import { NewDivider, Text, type PanelTab } from '../primitives';
import { ActivityEntryContainer } from './ActivityEntryContainer';
import { AttachmentViewerContainer } from './AttachmentViewerContainer';
import { IssueDescriptionPresenter } from '../presenters/IssueDescriptionPresenter';

/** Entries a long Comments or Activity tab shows before "Show earlier". */
const RECENT = 50;

/**
 * Which panel this is: Needs me's item, or any other issue (My work, an epic,
 * search results, the issue page).
 */
export type IssuePanelView = 'needs-me' | 'issue';

const COMPOSER_DISABLED =
  'Commenting from the app arrives with Jira write support.';

const COMPOSER_ACTIONS: Record<IssuePanelView, string[]> = {
  'needs-me': ['Change status…', 'Snooze…'],
  issue: ['Change status…', 'Log time…'],
};

// Seen marks sent this session, by issue: a reopened issue counts from here
// even before its cached details catch up.
const seenLocally = new Map<string, number>();
// A mark waits a tick so a remount of the same issue (StrictMode) cancels it.
const pendingSeen = new Map<string, ReturnType<typeof setTimeout>>();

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
  /** Why Needs me shows it, and the item's own actions; above the description. */
  reason?: ReactNode;
  /** More entries atop an Activity change's menu (Needs me's). */
  eventMenu?: (event: InboxEvent) => MenuEntry[];
  /**
   * What put the item in Needs me: the panel opens at it, a comment on the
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

/** The nearest scrolling ancestor of an element. */
function scrollerOf(element: HTMLElement) {
  for (let node = element.parentElement; node; node = node.parentElement) {
    if (/(auto|scroll)/.test(getComputedStyle(node).overflowY)) return node;
  }
  return null;
}

/** Scrolls `element` to the top of its scroller, unless it's already in view. */
function revealIfHidden(element: HTMLElement) {
  const scroller = scrollerOf(element);
  if (scroller) {
    const view = scroller.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    if (box.top >= view.top && box.top < view.bottom - box.height / 2) return;
  }
  element.scrollIntoView({ block: 'start' });
}

/**
 * One issue in the right panel: title, labels, why Needs me shows it, the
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
  const { platform } = usePlatform();
  const connection = useStore('jira.connection');
  const { keepDays } = useStore('app.preferences');
  const myId =
    connection?.status === 'connected' ? connection.account.id : undefined;
  // Long threads show the newest entries; `issue:tab` keys the ones expanded.
  const [shownAll, setShownAll] = useState<Set<string>>(() => new Set());
  // An issue opens at the top, on Comments; a Needs me item at what put it
  // there, once that has drawn (scrolled only if it's out of view).
  const focusComment = commentOf(focusEvent);
  const focusChange = focusEvent && !focusComment ? focusEvent.id : null;
  const [tab, setTab] = useState<IssueTab>(
    focusChange ? 'activity' : 'comments',
  );
  const focusRef = useRef<HTMLDivElement>(null);
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || !focusRef.current) return;
    focused.current = true;
    revealIfHidden(focusRef.current);
  });

  // Leaving the issue (another one, or the panel closing) marks it seen.
  const markSeen = useMutation('issueMarkSeen', { undoable: false });
  const runMarkSeen = markSeen.run;
  useEffect(() => {
    const pending = pendingSeen.get(issueKey);
    if (pending !== undefined) {
      clearTimeout(pending);
      pendingSeen.delete(issueKey);
    }
    return () => {
      pendingSeen.set(
        issueKey,
        setTimeout(() => {
          pendingSeen.delete(issueKey);
          seenLocally.set(issueKey, Date.now());
          void runMarkSeen({ key: issueKey });
        }, 0),
      );
    };
  }, [issueKey, runMarkSeen]);

  const data = details.data ?? undefined;
  const issue = data?.issue ?? known;
  // Not stored locally: no description or thread to show.
  const hasDetails = !(details.status === 'ready' && !data);
  const fetched = data?.detailsSyncedAt != null;
  const waiting = details.status === 'loading' || details.refreshing;
  const state = fetched ? 'ready' : waiting ? 'loading' : 'unavailable';
  const message = details.error
    ? `Couldn’t load it from Jira: ${details.error}`
    : 'Loads from Jira once it’s reachable.';

  // Comments and changes after this are new; null: nothing is.
  const localSeen = seenLocally.get(issueKey);
  const storedSeen = data?.seenAt ?? null;
  const seenAt =
    localSeen !== undefined ? Math.max(localSeen, storedSeen ?? 0) : storedSeen;
  const isMine = (comment: IssueComment) =>
    !!myId && comment.author?.id === myId;
  const commentIsNew = (comment: IssueComment) =>
    seenAt !== null && !isMine(comment) && comment.createdAt > seenAt;
  const eventIsNew = (event: InboxEvent) =>
    seenAt !== null && !event.self && event.at > seenAt;

  const comments = fetched && data ? data.comments : [];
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

  const drawComment = (comment: IssueComment) => (
    <ActivityEntryContainer
      key={comment.id}
      issueKey={issueKey}
      entry={{
        kind: 'comment',
        comment,
        mine: isMine(comment),
        renderAttachment: attachmentRenderer(comment.createdAt),
      }}
      now={now}
      unread={commentIsNew(comment)}
      anchorRef={comment.id === focusComment ? focusRef : undefined}
    />
  );

  const drawEvent = (event: InboxEvent) => {
    const commentId = commentIdOf(event);
    const comment = commentId
      ? comments.find((c) => c.id === commentId)
      : undefined;
    return (
      <ActivityEntryContainer
        key={event.id}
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
        anchorRef={event.id === focusChange ? focusRef : undefined}
      />
    );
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
    );
  }
  const shown = tabs.some((t) => t.value === tab)
    ? tab
    : (tabs[0]?.value ?? 'comments');

  /**
   * Where a long thread starts: the newest RECENT entries, reaching back to
   * the first new one (and the one the item is about) so they're shown.
   * Threads show newest first, as Jira does.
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
    body = (
      <IssueThreadPresenter
        state={state}
        message={message}
        entries={[
          ...(firstNew >= 0 ? [<NewDivider key="new" count={newCount} />] : []),
          ...comments.slice(from).reverse().map(drawComment),
        ]}
        empty="No comments yet."
        earlier={earlier('comments', from, 'comment')}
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
        entries={activity.slice(from).reverse().map(drawEvent)}
        empty={`No activity in the last ${keepDays} days.`}
        earlier={earlier('activity', from, 'change')}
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
        <Text variant={page ? 'page' : 'subtitle'} as={page ? 'h1' : 'h2'}>
          {title ?? issue?.summary ?? issueKey ?? ''}
        </Text>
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
            linkFor={linkFor}
            onOpenUrl={openUrl}
            renderAttachment={attachmentRenderer()}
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
          />
        )
      }
      body={body}
      composer={
        <IssueComposerPresenter
          placeholder={placeholder}
          actions={COMPOSER_ACTIONS[view]}
          shortcut={bindingLabel('Mod+Enter', platform)}
          disabledReason={COMPOSER_DISABLED}
        />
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
