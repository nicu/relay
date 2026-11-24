import { useMemo, useState, type ReactNode } from 'react';
import { formatAge } from '../../shared/format';
import { textChangeOf } from '../../shared/inbox-text';
import { ownCommentEntries, useActivityMenu } from '../hooks/useActivityMenu';
import { runCommand } from '../hooks/useCommands';
import { useCommentEditing } from '../hooks/useCommentEditing';
import { menuTriggers, type MenuEntry } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import { usePlatform } from '../hooks/usePlatform';
import { FieldAssistantEntryPresenter } from '../presenters/FieldAssistantEntryPresenter';
import { ThreadEntryPresenter } from '../presenters/ThreadEntryPresenter';
import { SyncMark, type MenuPoint } from '../primitives';
import {
  acceptedEntryView,
  commentEntryView,
  commentIdOf,
  eventEntryView,
  textChangeView,
  type ActivityEntry,
} from '../view-models/activityEntry';
import { syncMarkView } from '../view-models/syncStatus';
import { CommentEditContainer } from './CommentEditContainer';

interface ActivityEntryContainerProps {
  /** The issue it's about; none for a worklog check. */
  issueKey?: string;
  entry: ActivityEntry;
  now: number;
  unread: boolean;
  /** A hidden change, with why in `note`. */
  dim?: boolean;
  note?: string;
  /** More entries atop its menu (Inbox's). */
  extraMenu?: () => MenuEntry[];
  /** Its list's keyboard cursor is on it (the list has focus). */
  focused?: boolean;
  /** A hairline above it: an entry follows another. */
  separated?: boolean;
  /** A comment's Reply button (on hover). */
  onReply?: () => void;
  /** The reply box open under a comment. */
  reply?: ReactNode;
}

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
  focused,
  separated,
  onReply,
  reply,
}: ActivityEntryContainerProps) {
  const linkFor = useIssueLinks();
  const { shortcutFor } = usePlatform();
  const activityMenu = useActivityMenu();
  const [menuOpen, setMenuOpen] = useState(false);
  const event = entry.kind === 'event' ? entry.event : undefined;
  const textChange = useMemo(() => {
    const change = event && textChangeOf(event);
    return change ? { ...change, ...textChangeView(change) } : null;
  }, [event]);

  // One of your comments: Edit and Delete atop its menu, and its editor.
  const ownComment =
    entry.kind === 'comment' && entry.mine && issueKey ? entry.comment : null;
  const editing = useCommentEditing() === ownComment?.id && !!ownComment;

  const showMenu = (at?: MenuPoint) => {
    setMenuOpen(true);
    void activityMenu(
      issueKey,
      commentIdOf(entry),
      [
        ...(ownComment && issueKey
          ? ownCommentEntries(issueKey, ownComment.id)
          : []),
        ...(extraMenu?.() ?? []),
      ],
      at,
    ).finally(() => setMenuOpen(false));
  };

  const openUrl = (url: string) => void runCommand('app.openExternal', { url });
  const shared = {
    unread,
    dim,
    note,
    menuOpen,
    onContextMenu: menuTriggers(showMenu).onContextMenu,
    onMenu: showMenu,
    linkFor,
    focused,
    separated,
  };

  if (entry.kind === 'assistant') {
    const { event: work } = entry;
    const time = formatAge(work.at, now);
    if (work.kind === 'suggested') {
      return (
        <FieldAssistantEntryPresenter
          fieldName={work.fieldName}
          waiting={work.waiting}
          time={time}
          menuOpen={menuOpen}
          focused={focused}
          separated={separated}
          onShow={entry.onShow}
          onContextMenu={shared.onContextMenu}
          onMenu={showMenu}
        />
      );
    }
    return (
      <ThreadEntryPresenter
        {...shared}
        {...acceptedEntryView(work.fieldName, entry.me)}
        time={time}
      />
    );
  }

  if (entry.kind === 'comment') {
    const { comment } = entry;
    const mark = syncMarkView('comment', comment);
    return (
      <ThreadEntryPresenter
        {...shared}
        {...commentEntryView(entry, now, openUrl)}
        editor={
          editing && issueKey ? (
            <CommentEditContainer
              issueKey={issueKey}
              comment={comment}
              imageOf={entry.imageOf}
            />
          ) : undefined
        }
        mark={mark && <SyncMark {...mark} />}
        onReply={onReply}
        replyShortcut={onReply && shortcutFor('comments.reply')}
        reply={reply}
      />
    );
  }

  return (
    <ThreadEntryPresenter
      {...shared}
      {...eventEntryView(entry, textChange, now, openUrl)}
    />
  );
}
