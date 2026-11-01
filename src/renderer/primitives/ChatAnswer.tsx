import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './ChatAnswer.module.css';

/**
 * The Assistant's answer in a chat: a card (reference/assistant-current
 * §2). Its header (`✦ Assistant · title`, the time on the right), the
 * prose, the sources row (a hairline above), then the action footer on the
 * region fill. The footer is sticky at the card's foot: while a long card
 * runs past the bottom of its scroller, the footer floats there (the pop
 * fill and shadow) over its own card only, and settles at the card's end.
 */
export function ChatAnswer({
  testId,
  label = 'Assistant',
  title,
  status,
  time,
  dim,
  roomy,
  sources,
  footer,
  children,
}: {
  testId?: TestId;
  label?: string;
  /** What it answered (a recipe's name). */
  title?: string;
  /** Its state, after the title (`writing…`, `will answer next`). */
  status?: string;
  /** Its age, on the right. */
  time?: string;
  /** Drawn quieter (a discarded draft). */
  dim?: boolean;
  /** The Assistant page's measure: the prose a step larger. */
  roomy?: boolean;
  /** The sources row (`SourceRow`). */
  sources?: ReactNode;
  /** The action footer: a primary button, then the tools at the end. */
  footer?: ReactNode;
  children: ReactNode;
}) {
  const target = testId ?? 'chat-answer';
  return (
    <article
      {...testAttrs(target)}
      className={[styles.card, dim && styles.dim, roomy && styles.roomy]
        .filter(Boolean)
        .join(' ')}
    >
      <div className={styles.main}>
        <span className={styles.head}>
          <span className={styles.mark}>
            <Icon name="sparkle" size="sm" />
          </span>
          <span
            {...testAttrs(testPart(target, 'label'))}
            className={styles.label}
          >
            {label}
          </span>
          {title && (
            <span
              {...testAttrs(testPart(target, 'title'))}
              className={styles.meta}
            >
              · {title}
            </span>
          )}
          {status && (
            <span
              {...testAttrs(testPart(target, 'status'))}
              className={styles.meta}
            >
              · {status}
            </span>
          )}
          {time && (
            <span
              {...testAttrs(testPart(target, 'time'))}
              className={styles.time}
            >
              {time}
            </span>
          )}
        </span>
        <div {...testAttrs(testPart(target, 'body'))} className={styles.body}>
          {children}
        </div>
      </div>
      {sources && <div className={styles.sources}>{sources}</div>}
      {footer && (
        <div className={styles.foot}>
          <div className={styles.footBar}>{footer}</div>
        </div>
      )}
    </article>
  );
}

/** The footer's quiet icon tools, at its end; `ChatAnswerDivider` between groups. */
export function ChatAnswerTools({ children }: { children: ReactNode }) {
  return <span className={styles.tools}>{children}</span>;
}

/** A hairline between the footer's tools (before Discard). */
export function ChatAnswerDivider() {
  return <span className={styles.divider} role="separator" />;
}
