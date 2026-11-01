import type { ReactNode, Ref } from 'react';
import { deriveTestId, testAttrs, testPart, type TestId } from './testId';
import styles from './FieldSection.module.css';

/**
 * An issue's text field in place (the description, a rich-text field): a
 * heading line with its actions at the end, then the text. `hover` actions
 * (✦ Generate, a quiet field's Edit) show only while the pointer is over
 * the section, focus is in it, or it's `active`; they keep their room, so
 * nothing moves when they show.
 */
export function FieldSection({
  testId,
  heading,
  actions,
  hover,
  active,
  label,
  sectionRef,
  children,
}: {
  testId?: TestId;
  heading: ReactNode;
  actions?: ReactNode;
  hover?: ReactNode;
  /** Being edited, or a suggestion waits: the hover actions stay. */
  active?: boolean;
  /** The section's accessible name. */
  label?: string;
  /** The section, to scroll it into view (Show in issue). */
  sectionRef?: Ref<HTMLElement>;
  children?: ReactNode;
}) {
  const target = testId ?? deriveTestId('field-section', label);
  return (
    <section
      {...testAttrs(target)}
      ref={sectionRef}
      aria-label={label}
      className={active ? `${styles.section} ${styles.active}` : styles.section}
    >
      <span className={styles.heading}>
        <span
          {...testAttrs(testPart(target, 'heading'))}
          className={styles.title}
        >
          {heading}
        </span>
        {(hover || actions) && (
          <span className={styles.actions}>
            {hover && <span className={styles.hover}>{hover}</span>}
            {actions}
          </span>
        )}
      </span>
      {children && <div className={styles.body}>{children}</div>}
    </section>
  );
}
