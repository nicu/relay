import { useState, type ReactNode, type Ref } from 'react';
import type { InboxEvent } from '../../shared/data/inbox';
import type { IssueComment } from '../../shared/data/models';
import { formatAge } from '../../shared/format';
import {
  commentIdOf as eventCommentId,
  eventActor,
  eventText,
} from '../../shared/inbox-text';
import { runCommand } from '../hooks/useCommands';
import {
  menuTriggers,
  useContextMenu,
  type MenuEntry,
} from '../hooks/useContextMenu';
import { useIssueEntries, useIssueLinks } from '../hooks/useIssueLinks';
import { ThreadEntryPresenter } from '../presenters/ThreadEntryPresenter';
import type { MenuPoint } from '../primitives';

/** A comment counts as edited when it changed a minute or more after posting. */
const EDITED_AFTER = 60_000;

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

/** A stored comment (Comments), or a change from Jira's history or Needs me. */
export type ActivityEntry =
  | {
      kind: 'comment';
      comment: IssueComment;
      /** Written by the user: "You". */
      mine?: boolean;
      /** Draws a file the comment embeds. */
      renderAttachment?: (name: string, block: boolean) => ReactNode;
    }
  | {
      kind: 'event';
      event: InboxEvent;
      issueType?: string;
      /**
       * The stored comment a comment event is about: its body is drawn as on
       * Comments (Markdown, files, edited) instead of the event's plain text.
       */
      comment?: IssueComment;
      renderAttachment?: (name: string, block: boolean) => ReactNode;
    };

interface ActivityEntryContainerProps {
  /** The issue it's about; none for a worklog check. */
  issueKey?: string;
  entry: ActivityEntry;
  now: number;
  unread: boolean;
  /** A hidden change, with why in `note`. */
  dim?: boolean;
  note?: string;
  /** More entries atop its menu (Needs me's). */
  extraMenu?: () => MenuEntry[];
  /** The entry's element, to scroll to it. */
  anchorRef?: Ref<HTMLDivElement>;
}

/** The comment an entry is about, if any (an event's id is `c:<comment id>`). */
function commentIdOf(entry: ActivityEntry) {
  return entry.kind === 'comment'
    ? entry.comment.id
    : eventCommentId(entry.event);
}

const commentBody = (
  comment: IssueComment,
  renderAttachment?: (name: string, block: boolean) => ReactNode,
) =>
  ({
    kind: 'markdown',
    text: comment.body,
    onOpenUrl: openUrl,
    renderAttachment,
  }) as const;

const isEdited = (comment: IssueComment) =>
  comment.updatedAt - comment.createdAt >= EDITED_AFTER;

/**
 * One comment or change of an issue's thread, with its menu: the caller's
 * entries, then opening it in the browser and copying its link.
 */
export function ActivityEntryContainer({
  issueKey,
  entry,
  now,
  unread,
  dim,
  note,
  extraMenu,
  anchorRef,
}: ActivityEntryContainerProps) {
  const linkFor = useIssueLinks();
  const entriesFor = useIssueEntries();
  const openMenu = useContextMenu();
  const [menuOpen, setMenuOpen] = useState(false);

  const showMenu = (at?: MenuPoint) => {
    const extra = extraMenu?.() ?? [];
    const issue = entriesFor(issueKey, { commentId: commentIdOf(entry) });
    setMenuOpen(true);
    void openMenu(
      [
        ...extra,
        ...(extra.length > 0 ? [{ separator: true } as const] : []),
        issue.openInBrowser,
        issue.copyLink,
      ],
      at,
    ).finally(() => setMenuOpen(false));
  };

  const shared = {
    unread,
    dim,
    note,
    menuOpen,
    menuTriggers: menuTriggers(showMenu),
    onMenu: showMenu,
    linkFor,
    anchorRef,
  };

  if (entry.kind === 'comment') {
    const { comment } = entry;
    return (
      <ThreadEntryPresenter
        {...shared}
        actor={entry.mine ? 'You' : (comment.author?.name ?? 'Someone')}
        avatarUrl={comment.author?.avatarUrl}
        text="commented"
        time={formatAge(comment.createdAt, now)}
        edited={isEdited(comment)}
        body={commentBody(comment, entry.renderAttachment)}
        menuLabel="Comment options"
      />
    );
  }

  const { event, comment } = entry;
  return (
    <ThreadEntryPresenter
      {...shared}
      actor={eventActor(event)}
      avatarUrl={event.actor?.avatarUrl}
      text={eventText(event, entry.issueType)}
      time={formatAge(event.at, now)}
      edited={comment && isEdited(comment)}
      body={
        comment
          ? commentBody(comment, entry.renderAttachment)
          : event.body
            ? { kind: 'text', text: event.body }
            : undefined
      }
      menuLabel={comment ? 'Comment options' : 'Event options'}
    />
  );
}
