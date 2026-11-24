import type { ReactNode } from 'react';
import { Text } from '../primitives';
import styles from './TestingInstructionsPresenter.module.css';

/**
 * Where the Testing instructions condition looks (docs/rules.md › Testing
 * instructions): the field, then the template text that still counts as
 * not filled; the same for every rule.
 */
export function TestingInstructionsPresenter({
  field,
  template,
}: {
  /** The field picker. */
  field: ReactNode;
  /** The template's text field. */
  template: ReactNode;
}) {
  return (
    <div data-testid="testing-instructions" className={styles.form}>
      <span className={styles.part}>
        <Text testId="testing-instructions-field-label" variant="sideHeading">
          Field
        </Text>
        {field}
      </span>
      <span className={styles.part}>
        <Text
          testId="testing-instructions-template-label"
          variant="sideHeading"
        >
          Template text
        </Text>
        {template}
        <Text testId="testing-instructions-note" variant="detailMuted">
          Instructions still equal to this count as not filled. Empty: learned
          from your issues. Every rule with this condition uses both.
        </Text>
      </span>
    </div>
  );
}
