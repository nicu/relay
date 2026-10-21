import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './Suggestion.module.css';

/** A text field's state (the Assistant's context): has text, empty, a suggestion. */
export type FieldState = 'full' | 'empty' | 'suggestion';

/**
 * Text the Assistant wrote, waiting for the user: an accent bar and tint,
 * `✦ <title> · <meta>` over it, its actions and a note at the end under it.
 */
export function SuggestionBlock({
  title,
  meta,
  actions,
  note,
  children,
}: {
  title: string;
  meta?: string;
  actions?: ReactNode;
  /** Right-aligned beside the actions ("Writes to Jira on accept"). */
  note?: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.suggestion} role="group" aria-label={title}>
      <span className={styles.suggestionHead}>
        <Icon name="sparkle" size="sm" />
        {title}
        {meta && <span className={styles.meta}>· {meta}</span>}
      </span>
      {children}
      {(actions || note) && (
        <span className={styles.suggestionFoot}>
          {actions}
          {note && <span className={styles.note}>{note}</span>}
        </span>
      )}
    </div>
  );
}
