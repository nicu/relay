import type { MouseEvent, ReactNode } from 'react';
import type { DiffRun } from '../../shared/text-diff';
import {
  Avatar,
  ChangeCount,
  DiffText,
  EventBlock,
  MenuButton,
  Prose,
  ProseParagraph,
  Text,
  ThreadEntryFrame,
  ToolButton,
  testPart,
  type IssueLinkActions,
  type MenuPoint,
} from '../primitives';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import type { RenderAttachment } from './MarkdownPresenter';
import { RichTextPresenter } from './RichTextPresenter';

/**
 * What the entry quotes: a stored comment's rich text (its ADF, else its
 * Markdown), plain text, or a field's text with its word diff.
 */
export type ThreadEntryBody =
  | {
      kind: 'markdown';
      text: string;
      /** Jira's ADF, when it was stored with the comment. */
      adf?: unknown;
      onOpenUrl: (url: string) => void;
      /** Draws a file the comment embeds. */
      renderAttachment?: RenderAttachment;
    }
  | { kind: 'text'; text: string }
  | { kind: 'diff'; runs: DiffRun[] };

interface ThreadEntryPresenterProps {
  actor: string;
  avatarUrl?: string;
  /** What they did: "commented", "changed the status to Done". */
  text: string;
  /** "2h", "Mon". */
  time: string;
  /** Before the time: a change not in Jira yet (`SyncMark`). */
  mark?: ReactNode;
  edited?: boolean;
  /** A text change's size after `text`: "+1 −1", "+38 lines". */
  count?: { added?: number; removed?: number; unit?: 'line' };
  body?: ThreadEntryBody;
  /** Being edited (one of your comments): the editor in place of the body. */
  editor?: ReactNode;
  /** A comment's Reply button, under its ⋯ on hover. */
  onReply?: () => void;
  replyShortcut?: string;
  /** The reply box open under its text. */
  reply?: ReactNode;
  /** New since the user last looked: an accent bar. */
  unread?: boolean;
  /** A hidden change: drawn quieter, with why it was hidden in `note`. */
  dim?: boolean;
  /** "Hidden by Status changed by someone else". */
  note?: string;
  /** The ⋯ button's name: "Comment options". */
  menuLabel: string;
  /** Its menu is open. */
  menuOpen?: boolean;
  /**
   * Right-click (⇧F10 and the Menu key come from its list's cursor); none
   * where the entry is only read (an issue's preview): no menu, no ⋯.
   */
  onContextMenu?: (event: MouseEvent<HTMLElement>) => void;
  /** The ⋯ button: open the menu under it. */
  onMenu?: (at: MenuPoint) => void;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** Its list's keyboard cursor is on it. */
  focused?: boolean;
  /** A hairline above it: an entry follows another. */
  separated?: boolean;
}

/** One entry of a thread or of "What happened": who, what, when, what they wrote, and its menu. */
export function ThreadEntryPresenter({
  actor,
  avatarUrl,
  text,
  time,
  mark,
  edited,
  count,
  body,
  editor,
  onReply,
  replyShortcut,
  reply,
  unread = false,
  dim,
  note,
  menuLabel,
  menuOpen,
  onContextMenu,
  onMenu,
  linkFor,
  focused,
  separated,
}: ThreadEntryPresenterProps) {
  // A comment has rich text; the rest is a change, a worklog, an event.
  const target = body?.kind === 'markdown' ? 'comment' : 'activity-entry';
  return (
    <EventBlock
      testId={target}
      focused={focused}
      separated={separated}
      unread={unread}
      active={menuOpen}
      dim={dim}
      label={`${actor} ${text}, ${time}${note ? `, ${note}` : ''}`}
      onContextMenu={onContextMenu}
      action={
        <>
          {onMenu && (
            <MenuButton
              testId={testPart(target, 'menu')}
              label={menuLabel}
              expanded={menuOpen}
              onMenu={onMenu}
            />
          )}
          {onReply && (
            <ToolButton
              testId={testPart(target, 'reply')}
              icon="reply"
              label="Reply"
              shortcut={replyShortcut}
              size="sm"
              onClick={(event) => {
                event.stopPropagation();
                onReply();
              }}
            />
          )}
        </>
      }
    >
      <ThreadEntryFrame
        testId={testPart(target, 'frame')}
        lead={
          <Avatar
            testId={testPart(target, 'avatar')}
            name={actor}
            src={avatarUrl}
            size="sm"
          />
        }
        who={<span data-testid={testPart(target, 'author')}>{actor}</span>}
        what={<LinkedTextPresenter text={text} linkFor={linkFor} />}
        after={
          count && <ChangeCount testId={testPart(target, 'count')} {...count} />
        }
        time={
          <>
            {mark}
            <Text testId={testPart(target, 'time')} variant="age">
              {edited ? `${time} · edited` : time}
            </Text>
          </>
        }
      >
        {note && (
          <Text testId={testPart(target, 'note')} variant="age">
            {note}
          </Text>
        )}
        {editor}
        {!editor &&
          body?.kind === 'markdown' &&
          (body.text ? (
            <RichTextPresenter
              testId={testPart(target, 'body')}
              adf={body.adf}
              text={body.text}
              linkFor={linkFor}
              onOpenUrl={body.onOpenUrl}
              renderAttachment={body.renderAttachment}
              boxed
            />
          ) : (
            <Text testId={testPart(target, 'body')} variant="detailMuted">
              (empty)
            </Text>
          ))}
        {body?.kind === 'text' && body.text && (
          <Prose testId={testPart(target, 'body')} boxed plain>
            <ProseParagraph>
              <LinkedTextPresenter text={body.text} linkFor={linkFor} />
            </ProseParagraph>
          </Prose>
        )}
        {body?.kind === 'diff' && (
          <Prose testId={testPart(target, 'body')} boxed plain>
            <ProseParagraph>
              <DiffText runs={body.runs} />
            </ProseParagraph>
          </Prose>
        )}
        {reply}
      </ThreadEntryFrame>
    </EventBlock>
  );
}
