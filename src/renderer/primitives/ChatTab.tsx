import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './ChatTab.module.css';

/**
 * One tab of the chat's strip: its lead mark and label (a key in mono),
 * and its pin inside it. Pinned, the pin is drawn in the accent and
 * unpins (the tab goes); the selection's tab shows it quietly, to pin.
 */
export function ChatTab({
  testId,
  lead,
  mono,
  active,
  pinned,
  title,
  pinTitle,
  onShow,
  onPin,
  children,
}: {
  testId?: TestId;
  lead?: ReactNode;
  /** The label is an issue key. */
  mono?: boolean;
  active?: boolean;
  pinned?: boolean;
  /** The tab's tooltip: the chat's title. */
  title?: string;
  /** What the pin does, with its shortcut. */
  pinTitle: string;
  onShow: () => void;
  onPin: () => void;
  children: ReactNode;
}) {
  const className = [styles.tab, active && styles.on, pinned && styles.pinned]
    .filter(Boolean)
    .join(' ');
  return (
    <span {...testAttrs(testId, 'chat-tab', children)} className={className}>
      <button
        type="button"
        role="tab"
        aria-selected={!!active}
        className={styles.show}
        title={title}
        // A click switches tabs without a focus ring; keys still reach it.
        onMouseDown={(event) => event.preventDefault()}
        onClick={onShow}
      >
        {lead}
        <span className={mono ? `${styles.text} ${styles.mono}` : styles.text}>
          {children}
        </span>
      </button>
      <button
        data-testid={testPart(testId, 'pin')}
        type="button"
        className={styles.pin}
        aria-pressed={!!pinned}
        aria-label={pinned ? 'Pinned' : 'Pin'}
        title={pinTitle}
        onMouseDown={(event) => event.preventDefault()}
        onClick={onPin}
      >
        <Icon name="pin" size="xs" />
      </button>
    </span>
  );
}

/**
 * The chat's tabs in a row: too many for the width, they scroll sideways,
 * fading at the edges.
 */
export function ChatTabStrip({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.strip} role="tablist" aria-label={label}>
      {children}
    </div>
  );
}
