import { useMemo, useState, type ReactNode } from 'react';
import { bindingLabel } from '../../shared/keymap';
import { markdownAdf } from '../../shared/markdown-adf';
import {
  adfToEditor,
  editorToAdf,
  isEmptyAdf,
  type RichNode,
} from '../../shared/rich-text';
import { useAttachFiles } from '../data/useAttachFiles';
import { useMentions } from '../hooks/useMentions';
import { useMutation } from '../data/useMutation';
import {
  setCommentEditing,
  useCommentEditing,
} from '../hooks/useCommentEditing';
import { usePlatform } from '../hooks/usePlatform';
import { TextEditPresenter } from '../presenters/TextEditPresenter';
import { FieldAssistantEntryPresenter } from '../presenters/FieldAssistantEntryPresenter';
import type { FieldAssistantEvent } from '../../shared/field-suggestions';
import type { InboxEvent } from '../../shared/data/inbox';
import type { IssueComment } from '../../shared/data/models';
import { formatAge } from '../../shared/format';
import {
  commentIdOf as eventCommentId,
  eventActor,
  eventText,
  textChangeOf,
  type TextChange,
} from '../../shared/inbox-text';
import { diffWords, lineCount } from '../../shared/text-diff';
import { runCommand } from '../hooks/useCommands';
import { useActivityMenu } from '../hooks/useActivityMenu';
import { menuTriggers, type MenuEntry } from '../hooks/useContextMenu';
import { useIssueLinks } from '../hooks/useIssueLinks';
import {
  ThreadEntryPresenter,
  type ThreadEntryBody,
} from '../presenters/ThreadEntryPresenter';
import { RichTextEditor, SyncMark, type MenuPoint } from '../primitives';

/** A comment counts as edited when it changed a minute or more after posting. */
const EDITED_AFTER = 60_000;

const openUrl = (url: string) => void runCommand('app.openExternal', { url });

/** A stored comment (Comments), or a change from Jira's history or Inbox. */
export type ActivityEntry =
  | {
      kind: 'comment';
      comment: IssueComment;
      /** Written by the user: "You". */
      mine?: boolean;
      /** Draws a file the comment embeds. */
      renderAttachment?: (name: string, block: boolean) => ReactNode;
      /** An embedded image's address, for the editor (`richImageOf`). */
      imageOf?: (adf: RichNode) => string | null;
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
    }
  | {
      /** The Assistant's work on a field: it suggested text, or you accepted it. */
      kind: 'assistant';
      event: FieldAssistantEvent;
      /** The user, for "You accepted …". */
      me?: { name: string; avatarUrl?: string };
      /** Shows the waiting suggestion in its field. */
      onShow?: () => void;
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
  /** More entries atop its menu (Inbox's). */
  extraMenu?: () => MenuEntry[];
  /** Its list's keyboard cursor is on it (the list has focus). */
  focused?: boolean;
  /** A hairline above it: an entry follows another. */
  separated?: boolean;
}

/** The comment an entry is about, if any (an event's id is `c:<comment id>`). */
function commentIdOf(entry: ActivityEntry) {
  switch (entry.kind) {
    case 'comment':
      return entry.comment.id;
    case 'event':
      return eventCommentId(entry.event);
    default:
      return null;
  }
}

const commentBody = (
  comment: IssueComment,
  renderAttachment?: (name: string, block: boolean) => ReactNode,
) =>
  ({
    kind: 'markdown',
    text: comment.body,
    adf: comment.adf,
    onOpenUrl: openUrl,
    renderAttachment,
  }) as const;

/** A comment the app made that Jira doesn't have yet, or refused. */
const syncMark = (comment: IssueComment) =>
  comment.syncError ? (
    <SyncMark
      state="failed"
      title={`Jira refused this comment: ${comment.syncError}`}
    />
  ) : comment.pending ? (
    <SyncMark state="pending" title="Comment not in Jira yet" />
  ) : undefined;

const isEdited = (comment: IssueComment) =>
  comment.updatedAt - comment.createdAt >= EDITED_AFTER;

/**
 * A text field's change as drawn: set from empty counts and shows the new
 * text's lines; cleared, the old text's, struck through; changed, the words
 * added and removed, marked inline. Always the whole text.
 */
function textChangeView(change: TextChange): {
  count: { added?: number; removed?: number; unit?: 'line' };
  body: ThreadEntryBody;
} {
  if (change.how === 'set') {
    return {
      count: { added: lineCount(change.to), unit: 'line' },
      body: { kind: 'text', text: change.to },
    };
  }
  if (change.how === 'cleared') {
    return {
      count: { removed: lineCount(change.from), unit: 'line' },
      body: { kind: 'diff', runs: [{ text: change.from, op: 'del' }] },
    };
  }
  const diff = diffWords(change.from, change.to);
  return {
    count: { added: diff.added, removed: diff.removed },
    body: { kind: 'diff', runs: diff.runs },
  };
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
}: ActivityEntryContainerProps) {
  const linkFor = useIssueLinks();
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
  const [draft, setDraft] = useState<RichNode | null>(null);
  const mentions = useMentions();
  const attachFiles = useAttachFiles(issueKey ?? '');
  const editComment = useMutation('issueCommentEdit');
  const { platform } = usePlatform();
  const ownEntries = (): MenuEntry[] =>
    ownComment && issueKey
      ? [
          {
            label: 'Edit Comment',
            run: () =>
              void runCommand('comment.edit', {
                key: issueKey,
                id: ownComment.id,
              }),
          },
          {
            label: 'Delete Comment',
            run: () =>
              void runCommand('comment.delete', {
                key: issueKey,
                id: ownComment.id,
              }),
          },
          { separator: true },
        ]
      : [];

  // Unchanged (no draft) saves nothing; an emptied comment isn't saved.
  const saveEdit = (id: string) => {
    setCommentEditing(null);
    const adf = draft && editorToAdf(draft);
    setDraft(null);
    if (adf && !isEmptyAdf(adf) && issueKey) {
      void editComment.run({ key: issueKey, id, body: adf });
    }
  };
  const cancelEdit = () => {
    setDraft(null);
    setCommentEditing(null);
  };

  const showMenu = (at?: MenuPoint) => {
    setMenuOpen(true);
    void activityMenu(
      issueKey,
      commentIdOf(entry),
      [...ownEntries(), ...(extraMenu?.() ?? [])],
      at,
    ).finally(() => setMenuOpen(false));
  };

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
        actor="You"
        avatarUrl={entry.me?.avatarUrl}
        text={`accepted ${work.fieldName} from Assistant`}
        time={time}
        menuLabel="Event options"
      />
    );
  }

  if (entry.kind === 'comment') {
    const { comment } = entry;
    return (
      <ThreadEntryPresenter
        {...shared}
        editor={
          editing && issueKey ? (
            <TextEditPresenter
              editor={
                <RichTextEditor
                  label="Comment"
                  // Jira's rich text; one read before it was kept, from
                  // its Markdown.
                  initial={adfToEditor(
                    comment.adf ?? markdownAdf(comment.body),
                  )}
                  autoFocus
                  onChange={setDraft}
                  onSubmit={() => saveEdit(comment.id)}
                  onCancel={cancelEdit}
                  {...mentions}
                  onFiles={issueKey ? attachFiles : undefined}
                  imageOf={entry.imageOf}
                />
              }
              saveShortcut={bindingLabel('Mod+Enter', platform)}
              onSave={() => saveEdit(comment.id)}
              onCancel={cancelEdit}
            />
          ) : undefined
        }
        actor={entry.mine ? 'You' : (comment.author?.name ?? 'Someone')}
        avatarUrl={comment.author?.avatarUrl}
        text="commented"
        time={formatAge(comment.createdAt, now)}
        edited={isEdited(comment)}
        mark={syncMark(comment)}
        body={commentBody(comment, entry.renderAttachment)}
        menuLabel="Comment options"
      />
    );
  }

  const { comment } = entry;
  return (
    <ThreadEntryPresenter
      {...shared}
      actor={eventActor(entry.event)}
      avatarUrl={entry.event.actor?.avatarUrl}
      text={textChange?.text ?? eventText(entry.event, entry.issueType)}
      time={formatAge(entry.event.at, now)}
      edited={comment && isEdited(comment)}
      count={textChange?.count}
      body={
        textChange
          ? textChange.body
          : comment
            ? commentBody(comment, entry.renderAttachment)
            : entry.event.body
              ? { kind: 'text', text: entry.event.body }
              : undefined
      }
      menuLabel={comment ? 'Comment options' : 'Event options'}
    />
  );
}
