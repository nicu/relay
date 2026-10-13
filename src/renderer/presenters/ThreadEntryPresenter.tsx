import type { KeyboardEvent, MouseEvent, ReactNode, Ref } from 'react';
import {
  Avatar,
  EventBlock,
  MenuButton,
  Prose,
  ProseParagraph,
  Text,
  type IssueLinkActions,
  type MenuPoint,
} from '../primitives';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import { MarkdownPresenter } from './MarkdownPresenter';
import styles from './ThreadEntryPresenter.module.css';

/** What the entry quotes: a stored comment's Markdown, or plain text. */
export type ThreadEntryBody =
  | {
      kind: 'markdown';
      text: string;
      onOpenUrl: (url: string) => void;
      /** Draws a file the comment embeds. */
      renderAttachment?: (name: string, block: boolean) => ReactNode;
    }
  | { kind: 'text'; text: string };

interface ThreadEntryPresenterProps {
  actor: string;
  avatarUrl?: string;
  /** What they did: "commented", "changed the status to Done". */
  text: string;
  /** "2h", "Mon". */
  time: string;
  edited?: boolean;
  body?: ThreadEntryBody;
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
  /** Right-click, ⇧F10 and the Menu key on the focused entry. */
  menuTriggers: {
    onContextMenu: (event: MouseEvent<HTMLElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
  /** The ⋯ button: open the menu under it. */
  onMenu: (at: MenuPoint) => void;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** The entry's element, to scroll to it. */
  anchorRef?: Ref<HTMLDivElement>;
}

/** One entry of a thread or of "What happened": who, what, when, what they wrote, and its menu. */
export function ThreadEntryPresenter({
  actor,
  avatarUrl,
  text,
  time,
  edited,
  body,
  unread = false,
  dim,
  note,
  menuLabel,
  menuOpen,
  menuTriggers,
  onMenu,
  linkFor,
  anchorRef,
}: ThreadEntryPresenterProps) {
  return (
    <EventBlock
      blockRef={anchorRef}
      unread={unread}
      active={menuOpen}
      dim={dim}
      label={`${actor} ${text}, ${time}${note ? `, ${note}` : ''}`}
      {...menuTriggers}
      action={
        <MenuButton label={menuLabel} expanded={menuOpen} onMenu={onMenu} />
      }
    >
      <div className={styles.entry}>
        <Avatar name={actor} src={avatarUrl} size="sm" />
        <div className={styles.body}>
          <span className={styles.line}>
            <span className={styles.what}>
              <Text variant="body">{actor}</Text>{' '}
              <Text variant="detailMuted">
                <LinkedTextPresenter text={text} linkFor={linkFor} />
              </Text>
            </span>
            <span className={styles.time}>
              <Text variant="age">{edited ? `${time} · edited` : time}</Text>
            </span>
          </span>
          {note && <Text variant="age">{note}</Text>}
          {body?.kind === 'markdown' &&
            (body.text ? (
              <MarkdownPresenter
                text={body.text}
                linkFor={linkFor}
                onOpenUrl={body.onOpenUrl}
                renderAttachment={body.renderAttachment}
                boxed
              />
            ) : (
              <Text variant="detailMuted">(empty)</Text>
            ))}
          {body?.kind === 'text' && body.text && (
            <Prose boxed plain>
              <ProseParagraph>
                <LinkedTextPresenter text={body.text} linkFor={linkFor} />
              </ProseParagraph>
            </Prose>
          )}
        </div>
      </div>
    </EventBlock>
  );
}
