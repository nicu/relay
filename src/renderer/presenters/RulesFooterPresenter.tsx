import type { ReactNode } from 'react';
import { Button, KeyStrip } from '../primitives';
import styles from './RulesFooterPresenter.module.css';

/**
 * How rules combine, and ⌘R Dry run all. `question`: the stored-changes
 * question after a list action, when there is one.
 */
export function RulesFooterPresenter({
  shortcut,
  onDryRunAll,
  question,
}: {
  shortcut?: string;
  onDryRunAll: () => void;
  question?: ReactNode;
}) {
  return (
    <KeyStrip>
      <span className={styles.text}>
        Every matching rule runs, top to bottom. Inbox wins over Hide.
      </span>
      {question}
      <span className={styles.action}>
        <Button variant="flat" shortcut={shortcut} onClick={onDryRunAll}>
          Dry run all
        </Button>
      </span>
    </KeyStrip>
  );
}
