import { Button, KeyStrip } from '../primitives';
import styles from './RulesFooterPresenter.module.css';

/** How rules combine, and ⌘R Dry run all. */
export function RulesFooterPresenter({
  shortcut,
  onDryRunAll,
}: {
  shortcut?: string;
  onDryRunAll: () => void;
}) {
  return (
    <KeyStrip>
      <span className={styles.text}>
        Every matching rule runs, top to bottom. Needs me wins over Hide.
      </span>
      <span className={styles.action}>
        <Button variant="flat" shortcut={shortcut} onClick={onDryRunAll}>
          Dry run all
        </Button>
      </span>
    </KeyStrip>
  );
}
