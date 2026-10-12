import type { KeyboardEvent, MouseEvent, Ref } from 'react';
import {
  Avatar,
  EventBlock,
  Quote,
  Text,
  ToolButton,
  type IssueLinkActions,
} from '../primitives';
import { LinkedTextPresenter } from './LinkedTextPresenter';
import styles from './InboxEventPresenter.module.css';

interface InboxEventPresenterProps {
  actor: string;
  avatarUrl?: string;
  text: string;
  time: string;
  /** A comment's full text. */
  quote?: string;
  unread: boolean;
  /** A hidden change: drawn quieter, with why it was hidden in `note`. */
  dim?: boolean;
  /** "Hidden by Status changed by someone else". */
  note?: string;
  /** Its menu is open. */
  menuOpen?: boolean;
  /** Right-click, ⇧F10 and the Menu key on the focused event. */
  menuTriggers: {
    onContextMenu: (event: MouseEvent<HTMLElement>) => void;
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
  };
  /** The ⋯ button: open the menu under it. */
  onMenu: (at: { x: number; y: number }) => void;
  linkFor: (key: string) => IssueLinkActions & { href: string };
  /** The event's element, to scroll to it. */
  anchorRef?: Ref<HTMLDivElement>;
}

/** One entry of "What happened": who, what, when, the comment, and its menu. */
export function InboxEventPresenter({
  actor,
  avatarUrl,
  text,
  time,
  quote,
  unread,
  dim,
  note,
  menuOpen,
  menuTriggers,
  onMenu,
  linkFor,
  anchorRef,
}: InboxEventPresenterProps) {
  return (
    <EventBlock
      blockRef={anchorRef}
      unread={unread}
      active={menuOpen}
      dim={dim}
      label={`${actor} ${text}, ${time}${note ? `, ${note}` : ''}`}
      {...menuTriggers}
      action={
        <ToolButton
          icon="more"
          label="Event options"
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
      <div className={styles.event}>
        <Avatar name={actor} src={avatarUrl} size="sm" />
        <span className={styles.body}>
          <span className={styles.line}>
            <span className={styles.what}>
              <Text variant="body">{actor}</Text>{' '}
              <Text variant="detailMuted">
                <LinkedTextPresenter text={text} linkFor={linkFor} />
              </Text>
            </span>
            <span className={styles.time}>
              <Text variant="age">{time}</Text>
            </span>
          </span>
          {note && <Text variant="age">{note}</Text>}
          {quote && (
            <Quote>
              <LinkedTextPresenter text={quote} linkFor={linkFor} />
            </Quote>
          )}
        </span>
      </div>
    </EventBlock>
  );
}
