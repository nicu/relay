import type { ReactNode } from 'react';
import { Icon, type IconName } from './Icon';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './ChatBubble.module.css';

/** One of a user message's always-shown text buttons (`✎ Edit`). */
export interface ChatBubbleAction {
  icon: IconName;
  label: string;
  onClick: () => void;
}

/**
 * The user's message in a chat with the Assistant (reference/assistant-current
 * §2): a filled bubble on the right, then always `time · Edit · Copy` under
 * it as small faint text buttons. `ran`: a recipe that ran, an accent pill
 * with the ✦ (`time · Run again`). `external`: asked in an outside app, so
 * no answer follows here: outlined instead of filled, under a tag naming it.
 */
export function ChatBubble({
  testId,
  ran,
  external,
  time,
  actions = [],
  children,
}: {
  testId?: TestId;
  ran?: boolean;
  /** The app it went to, and its glyph (`Claude Code · relay`). */
  external?: { icon: IconName; label: string };
  time?: string;
  actions?: ChatBubbleAction[];
  children: ReactNode;
}) {
  const target = testId ?? 'chat-bubble';
  return (
    <div {...testAttrs(target)} className={styles.turn}>
      {external && (
        <span {...testAttrs(testPart(target, 'tag'))} className={styles.tag}>
          <Icon name={external.icon} size="sm" />
          {external.label}
          <Icon name="arrow-up-right" size="sm" />
        </span>
      )}
      <span
        {...testAttrs(testPart(target, 'text'))}
        className={[
          styles.bubble,
          ran && styles.ran,
          external && styles.external,
        ]
          .filter(Boolean)
          .join(' ')}
      >
        {ran && (
          <span className={styles.mark}>
            <Icon name="sparkle" size="sm" />
          </span>
        )}
        {children}
      </span>
      {(time || actions.length > 0) && (
        <span className={styles.meta}>
          {time && (
            <span
              {...testAttrs(testPart(target, 'time'))}
              className={styles.time}
            >
              {time}
            </span>
          )}
          {actions.map((action) => (
            <button
              {...testAttrs(testPart(target, action.label))}
              key={action.label}
              type="button"
              className={styles.action}
              onClick={action.onClick}
            >
              <Icon name={action.icon} size="sm" />
              {action.label}
            </button>
          ))}
        </span>
      )}
    </div>
  );
}
