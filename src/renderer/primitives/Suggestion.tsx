import type { ReactNode } from 'react';
import type { FieldState } from '../../shared/field-suggestions';
import { Icon } from './Icon';
import { testAttrs, testPart, type TestId } from './testId';
import styles from './Suggestion.module.css';

/** A text field's state (the Assistant's context): has text, empty, a suggestion. */
export type { FieldState };

/**
 * Text the Assistant wrote, waiting for the user: an accent bar and tint,
 * `✦ <title> · <meta>` over it, its actions and a note at the end under it.
 */
export function SuggestionBlock({
  testId,
  title,
  meta,
  actions,
  note,
  children,
}: {
  testId?: TestId;
  title: string;
  meta?: string;
  actions?: ReactNode;
  /** Right-aligned beside the actions ("Writes to Jira on accept"). */
  note?: string;
  children: ReactNode;
}) {
  const target = testId ?? 'suggestion';
  return (
    <div
      {...testAttrs(target)}
      className={styles.suggestion}
      role="group"
      aria-label={title}
    >
      <span
        {...testAttrs(testPart(target, 'title'))}
        className={styles.suggestionHead}
      >
        <Icon name="sparkle" size="sm" />
        {title}
        {meta && (
          <span
            {...testAttrs(testPart(target, 'meta'))}
            className={styles.meta}
          >
            · {meta}
          </span>
        )}
      </span>
      {children}
      {(actions || note) && (
        <span className={styles.suggestionFoot}>
          {actions}
          {note && (
            <span
              {...testAttrs(testPart(target, 'note'))}
              className={styles.note}
            >
              {note}
            </span>
          )}
        </span>
      )}
    </div>
  );
}
