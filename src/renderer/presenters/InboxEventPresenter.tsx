import type { KeyboardEvent, MouseEvent } from 'react';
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
}

/** One entry of "What happened": who, what, when, the comment, and its menu. */
export function InboxEventPresenter({
  actor,
  avatarUrl,
  text,
  time,
  quote,
  unread,
  menuOpen,
  menuTriggers,
  onMenu,
  linkFor,
}: InboxEventPresenterProps) {
  return (
    <EventBlock
      unread={unread}
      active={menuOpen}
      label={`${actor} ${text}, ${time}`}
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
