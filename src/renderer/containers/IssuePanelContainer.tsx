import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  MAX_VIEWED_BYTES,
  attachmentUrl,
  findAttachment,
  isImage,
} from '../../shared/attachments';
import type { InboxEvent, InboxIssue } from '../../shared/data/inbox';
import type { Attachment, IssueComment } from '../../shared/data/models';
import { formatAge, formatBytes } from '../../shared/format';
import { eventActor, eventText } from '../../shared/inbox-text';
import { bindingLabel } from '../../shared/keymap';
import { epicTone, statusKind } from '../../shared/workflow';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { runCommand } from '../hooks/useCommands';
import {
  menuTriggers,
  useContextMenu,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { useNow } from '../hooks/useNow';
import { usePlatform } from '../hooks/usePlatform';
import { useStore } from '../hooks/useStore';
import { IssuePanelLayout } from '../layouts/IssuePanelLayout';
import {
  AttachmentRefPresenter,
  type AttachmentRefView,
} from '../presenters/AttachmentRefPresenter';
import { InboxEventPresenter } from '../presenters/InboxEventPresenter';
import { IssueAttachmentsPresenter } from '../presenters/IssueAttachmentsPresenter';
import { IssueCommentPresenter } from '../presenters/IssueCommentPresenter';
import { IssueComposerPresenter } from '../presenters/IssueComposerPresenter';
import { IssueLabelsPresenter } from '../presenters/IssueLabelsPresenter';
import {
  IssueTabsPresenter,
  type IssueTab,
} from '../presenters/IssueTabsPresenter';
import { IssueThreadPresenter } from '../presenters/IssueThreadPresenter';
import {
  NewDivider,
  Text,
  type PanelTab,
  type PriorityLevel,
} from '../primitives';
import { AttachmentViewerContainer } from './AttachmentViewerContainer';
import { IssueDescriptionPresenter } from '../presenters/IssueDescriptionPresenter';

/** Entries a long Comments or Activity tab shows before "Show earlier". */
const RECENT = 50;

/** Which panel this is: Needs me's item, or an issue list's issue. */
export type IssuePanelView = 'needs-me' | 'my-work';

/** A comment counts as edited when it changed a minute or more after posting. */
const EDITED_AFTER = 60_000;

const COMPOSER_DISABLED =
  'Commenting from the app arrives with Jira write support.';

const COMPOSER_ACTIONS: Record<IssuePanelView, string[]> = {
  'needs-me': ['Change status…', 'Snooze…'],
  'my-work': ['Change status…', 'Log time…'],
};

const DEFAULT_TAB: Record<IssuePanelView, IssueTab> = {
  'needs-me': 'activity',
  'my-work': 'comments',
};

// Whether the panel opens scrolled to the thread when the description pushes
// it below the fold: Needs me is about what happened.
const REVEAL_THREAD: Record<IssuePanelView, boolean> = {
  'needs-me': true,
  'my-work': false,
};

/** Images in the description load late; the panel waits this long for them. */
const REVEAL_WAIT = 2000;

// The tab last picked in each view, for this session.
const lastTab: Partial<Record<IssuePanelView, IssueTab>> = {};

const PRIORITY_LEVELS: readonly PriorityLevel[] = [
  'highest',
  'high',
  'medium',
  'low',
  'lowest',
];

function priorityLevel(name: string): PriorityLevel | undefined {
  const level = name.trim().toLowerCase();
  return PRIORITY_LEVELS.find((known) => known === level);
}

// Seen marks sent this session, by issue: a reopened issue counts from here
// even before its cached details catch up.
const seenLocally = new Map<string, number>();
// A mark waits a tick so a remount of the same issue (StrictMode) cancels it.
const pendingSeen = new Map<string, ReturnType<typeof setTimeout>>();

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

/** Images the viewer shows; every other file opens in Jira. */
const viewable = (attachment: Attachment) =>
  isImage(attachment) && attachment.size <= MAX_VIEWED_BYTES;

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
}: IssuePanelContainerProps & { issueKey: string }) {
  const details = useIssueDetails(issueKey);
  const now = useNow();
  const linkFor = useIssueLinks();
  const openMenu = useContextMenu();
  const { platform } = usePlatform();
  const connection = useStore('jira.connection');
  const myId =
    connection?.status === 'connected' ? connection.account.id : undefined;
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // Long threads show the newest entries; `issue:tab` keys the ones expanded.
  const [shownAll, setShownAll] = useState<Set<string>>(() => new Set());
  const [tab, setTab] = useState<IssueTab>(
    () => lastTab[view] ?? DEFAULT_TAB[view],
  );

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

  // Attachments: images open in the viewer, other files in Jira.
  const attachments = fetched && data ? data.attachments : [];
  const images = attachments.filter(viewable);
  const [viewing, setViewing] = useState<string | null>(null);
  const closeViewer = useCallback(() => setViewing(null), []);

  // A long description would hide the thread: open scrolled to it. Images
  // grow the description as they load, so it's checked again while they do,
  // until the user scrolls.
  const scrollRef = useRef<HTMLDivElement>(null);
  const tabsRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const scroll = scrollRef.current;
    if (!REVEAL_THREAD[view] || state !== 'ready' || !scroll) return;
    const reveal = () => {
      const tabs = tabsRef.current;
      if (!tabs) return false;
      const top =
        tabs.getBoundingClientRect().top - scroll.getBoundingClientRect().top;
      // Half the panel still shows the thread: no need.
      if (top <= scroll.clientHeight / 2) return false;
      scroll.scrollTop += top;
      return true;
    };
    if (reveal()) return;
    const observer = new ResizeObserver(() => {
      if (reveal()) stop();
    });
    const stop = () => {
      observer.disconnect();
      clearTimeout(timer);
      scroll.removeEventListener('wheel', stop);
      scroll.removeEventListener('keydown', stop);
    };
    const timer = setTimeout(stop, REVEAL_WAIT);
    for (const child of scroll.children) observer.observe(child);
    scroll.addEventListener('wheel', stop, { passive: true });
    scroll.addEventListener('keydown', stop);
    return stop;
  }, [issueKey, view, state]);
  const openAttachment = (attachment: Attachment) => {
    if (viewable(attachment)) setViewing(attachment.id);
    else void runCommand('attachments.openInJira', { id: attachment.id });
  };
  /** Draws the files a description or comment (posted at `near`) embeds. */
  const attachmentRenderer =
    (near?: number) => (name: string, block: boolean) => {
      const found = findAttachment(attachments, name, near);
      const view: AttachmentRefView = !found
        ? { kind: 'missing', name }
        : viewable(found)
          ? {
              kind: 'image',
              name: found.filename,
              src: attachmentUrl(found.id, 'thumb'),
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

  const issueUrl = linkFor(issueKey).href;
  // Open in browser and copy link, for a comment or a change, after `extra`.
  const entryMenu = (
    id: string,
    commentId: string | null,
    at?: { x: number; y: number },
    extra: MenuEntry[] = [],
  ) => {
    const url =
      commentId && issueUrl
        ? `${issueUrl}?focusedCommentId=${commentId}`
        : issueUrl;
    setMenuFor(id);
    void openMenu(
      [
        ...extra,
        ...(extra.length > 0 ? [{ separator: true } as const] : []),
        {
          label: commentId ? 'Open comment in browser' : 'Open in browser',
          accelerator: 'CmdOrCtrl+Enter',
          enabled: !!url,
          run: () => openUrl(url),
        },
        {
          label: commentId ? 'Copy link to comment' : 'Copy link',
          accelerator: 'Shift+CmdOrCtrl+C',
          enabled: !!url,
          run: () => void runCommand('app.copyText', { text: url }),
        },
      ],
      at,
    ).finally(() => setMenuFor(null));
  };

  const drawComment = (comment: IssueComment) => {
    const id = `comment:${comment.id}`;
    const open = (at?: { x: number; y: number }) =>
      entryMenu(id, comment.id, at);
    return (
      <IssueCommentPresenter
        key={comment.id}
        author={isMine(comment) ? 'You' : (comment.author?.name ?? 'Someone')}
        avatarUrl={comment.author?.avatarUrl}
        time={formatAge(comment.createdAt, now)}
        edited={comment.updatedAt - comment.createdAt >= EDITED_AFTER}
        body={comment.body}
        unread={commentIsNew(comment)}
        menuOpen={menuFor === id}
        menuTriggers={menuTriggers(open)}
        onMenu={open}
        linkFor={linkFor}
        onOpenUrl={openUrl}
        renderAttachment={attachmentRenderer(comment.createdAt)}
      />
    );
  };

  const drawEvent = (event: InboxEvent) => {
    const id = `event:${event.id}`;
    const commentId = event.id.startsWith('c:') ? event.id.slice(2) : null;
    const open = (at?: { x: number; y: number }) =>
      entryMenu(id, commentId, at, eventMenu?.(event));
    return (
      <InboxEventPresenter
        key={event.id}
        actor={eventActor(event)}
        avatarUrl={event.actor?.avatarUrl}
        text={eventText(event, issue?.type)}
        time={formatAge(event.at, now)}
        quote={event.body}
        unread={eventIsNew(event)}
        menuOpen={menuFor === id}
        menuTriggers={menuTriggers(open)}
        onMenu={open}
        linkFor={linkFor}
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
  const pickTab = (next: IssueTab) => {
    lastTab[view] = next;
    setTab(next);
  };

  /**
   * Where a long thread starts: the newest RECENT entries, reaching back to
   * the first new one so every new entry is shown. Threads show newest first,
   * as Jira does.
   */
  const startOf = (which: IssueTab, length: number, keep: number) => {
    if (length <= RECENT || shownAll.has(`${issueKey}:${which}`)) return 0;
    const start = length - RECENT;
    return keep >= 0 ? Math.min(start, keep) : start;
  };
  const earlier = (which: IssueTab, hidden: number, noun: string) =>
    hidden > 0
      ? {
          label: `Show ${hidden} earlier ${noun}${hidden === 1 ? '' : 's'}`,
          onShow: () =>
            setShownAll((all) => new Set(all).add(`${issueKey}:${which}`)),
        }
      : undefined;

  let body: ReactNode;
  if (!hasDetails) {
    body = null;
  } else if (shown === 'comments') {
    const from = startOf('comments', comments.length, firstNew);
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
    const from = startOf('activity', activity.length, firstNewEvent);
    body = (
      <IssueThreadPresenter
        state={details.status === 'loading' ? 'loading' : 'ready'}
        entries={activity.slice(from).reverse().map(drawEvent)}
        empty="No activity in the last 30 days."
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
      scrollRef={scrollRef}
      tabsRef={tabsRef}
      header={header}
      title={
        <Text variant="subtitle" as="h2">
          {title ?? issue?.summary ?? issueKey ?? ''}
        </Text>
      }
      labels={
        issue && (
          <IssueLabelsPresenter
            status={{ kind: statusKind(issue.status), name: issue.status.name }}
            assignee={data?.assignee}
            priority={
              data?.priority
                ? { name: data.priority, level: priorityLevel(data.priority) }
                : undefined
            }
            epic={
              epic
                ? { name: epic.summary || epic.key, tone: epicTone(epic.key) }
                : undefined
            }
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
            items={attachments.map((attachment) => ({
              id: attachment.id,
              name: attachment.filename,
              meta: `${formatBytes(attachment.size)} · ${formatAge(attachment.createdAt, now)}`,
              thumbnail: viewable(attachment)
                ? attachmentUrl(attachment.id, 'thumb')
                : undefined,
              action: viewable(attachment) ? 'View' : 'Open in Jira',
            }))}
            onOpen={(id) => {
              const attachment = attachments.find((a) => a.id === id);
              if (attachment) openAttachment(attachment);
            }}
          />
        )
      }
      tabs={
        tabs.length > 0 && (
          <IssueTabsPresenter tabs={tabs} value={shown} onChange={pickTab} />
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
            images={images}
            startId={viewing}
            onClose={closeViewer}
          />
        )
      }
    />
  );
}
