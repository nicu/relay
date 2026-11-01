import type { ReactNode } from 'react';
import { KeyStrip } from '../primitives';
import styles from './RulesFooterPresenter.module.css';

/**
 * How rules combine. `question`: the stored-changes question after a list
 * action, when there is one.
 */
export function RulesFooterPresenter({ question }: { question?: ReactNode }) {
  return (
    <KeyStrip testId="rules-footer">
      <span data-testid="rules-footer-text" className={styles.text}>
        Every matching rule runs, top to bottom. Inbox wins over Hide.
      </span>
      {question}
    </KeyStrip>
  );
}
