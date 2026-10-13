import type { KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react';
import {
  Avatar,
  EventBlock,
  Text,
  ToolButton,
  type IssueLinkActions,
} from '../primitives';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './IssueCommentPresenter.module.css';

interface IssueCommentPresenterProps {
  author: string;
  avatarUrl?: string;
  /** After the name: "commented" unless told ("mentioned you in a comment"). */
  verb?: string;
  /** "2h", "Mon". */
  time: string;
  edited?: boolean;
  /** Markdown. */
  body: string;
  /** New since the user last opened the issue: an accent bar. */
  unread?: boolean;
  /** Hidden by a rule (a dry run): drawn quieter, with why in `note`. */
  dim?: boolean;
  /** "Hidden by Status changed by someone else". */
  note?: string;
  /** Its menu is open. */
  menuOpen?: boolean;
  /** Right-click, ⇧F10 and the Menu key on the focused comment. */
  menuTriggers: {
    onContextMenu: (event: MouseEvent<HTMLElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
  /** The ⋯ button: open the menu under it. */
  onMenu: (at: { x: number; y: number }) => void;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  onOpenUrl: (url: string) => void;
  /** Draws a file the comment embeds. */
  renderAttachment?: (name: string, block: boolean) => ReactNode;
  /** The comment's element, to scroll to it. */
  anchorRef?: Ref<HTMLDivElement>;
}

/** One comment of an issue's thread: who, when, what they wrote, and its menu. */
export function IssueCommentPresenter({
  author,
  avatarUrl,
  verb = 'commented',
  time,
  edited,
  body,
  unread = false,
  dim,
  note,
  menuOpen,
  menuTriggers,
  onMenu,
  linkFor,
  onOpenUrl,
  renderAttachment,
  anchorRef,
}: IssueCommentPresenterProps) {
  return (
    <EventBlock
      blockRef={anchorRef}
      unread={unread}
      active={menuOpen}
      dim={dim}
      label={`${author} ${verb}, ${time}${note ? `, ${note}` : ''}`}
      {...menuTriggers}
      action={
        <ToolButton
          icon="more"
          label="Comment options"
          size="sm"
          popup
          expanded={menuOpen}
          onClick={(event) => {
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            onMenu({ x: rect.left, y: rect.bottom + 4 });
          }}
        />
      }
    >
      <article className={styles.comment}>
        <Avatar name={author} src={avatarUrl} size="sm" />
        <div className={styles.body}>
          <span className={styles.line}>
            <span className={styles.author}>
              <Text variant="body" truncate>
                {author}
              </Text>
              <Text variant="detailMuted">{verb}</Text>
            </span>
            <Text variant="age">{edited ? `${time} · edited` : time}</Text>
          </span>
          {note && <Text variant="age">{note}</Text>}
          {body ? (
            <MarkdownPresenter
              text={body}
              linkFor={linkFor}
              onOpenUrl={onOpenUrl}
              renderAttachment={renderAttachment}
              boxed
            />
          ) : (
            <Text variant="detailMuted">(empty)</Text>
          )}
        </div>
      </article>
    </EventBlock>
  );
}
