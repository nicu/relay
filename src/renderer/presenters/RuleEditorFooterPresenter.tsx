import { Button, Divider } from '../primitives';
import styles from './RuleEditorFooterPresenter.module.css';

/**
 * `Delete` (or `Reset to default` for built-ins) … `Dry run`; while edited,
 * `Delete … Dry run Restore Save ⌘S`.
 */
export function RuleEditorFooterPresenter({
  shortcut,
  builtIn,
  unsaved,
  saveShortcut,
  onSave,
  onRestore,
  onDryRun,
  onDelete,
  onReset,
}: {
  shortcut?: string;
  builtIn: boolean;
  /** Edits not saved yet: Save and Restore show. */
  unsaved: boolean;
  saveShortcut?: string;
  onSave: () => void;
  onRestore: () => void;
  onDryRun: () => void;
  onDelete: () => void;
  onReset: () => void;
}) {
  return (
    <>
      <Divider />
      <div className={styles.footer}>
        {builtIn ? (
          <Button variant="flat" onClick={onReset}>
            Reset to default
          </Button>
        ) : (
          <Button variant="flat" onClick={onDelete}>
            Delete
          </Button>
        )}
        <span className={styles.start} />
        <Button
          variant={unsaved ? 'flat' : 'default'}
          shortcut={shortcut}
          onClick={onDryRun}
        >
          Dry run
        </Button>
        {unsaved && (
          <>
            <Button variant="flat" onClick={onRestore}>
              Restore
            </Button>
            <Button variant="primary" shortcut={saveShortcut} onClick={onSave}>
              Save
            </Button>
          </>
        )}
      </div>
    </>
  );
}
