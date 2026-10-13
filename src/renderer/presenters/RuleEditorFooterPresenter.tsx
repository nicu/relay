import { Button, Divider } from '../primitives';
import styles from './RuleEditorFooterPresenter.module.css';

/** `Dry run ⌘R` … `Delete` (or `Reset to default` for built-ins). */
export function RuleEditorFooterPresenter({
  shortcut,
  builtIn,
  onDryRun,
  onDelete,
  onReset,
}: {
  shortcut?: string;
  builtIn: boolean;
  onDryRun: () => void;
  onDelete: () => void;
  onReset: () => void;
}) {
  return (
    <>
      <Divider />
      <div className={styles.footer}>
        <Button shortcut={shortcut} onClick={onDryRun}>
          Dry run
        </Button>
        {builtIn ? (
          <Button variant="flat" onClick={onReset}>
            Reset to default
          </Button>
        ) : (
          <Button variant="flat" onClick={onDelete}>
            Delete
          </Button>
        )}
      </div>
    </>
  );
}
