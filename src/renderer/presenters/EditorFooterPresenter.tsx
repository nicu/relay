import { Button, Divider } from '../primitives';
import styles from './EditorFooterPresenter.module.css';

export interface EditorFooterAction {
  label: string;
  shortcut?: string;
  onClick: () => void;
}

/**
 * An editor panel's footer: the leading action (Delete, Reset to default) …
 * the secondary one, when given (Duplicate); while edited, `Restore` (when
 * given) and `Save ⌘S` too, and the secondary one steps back.
 */
export function EditorFooterPresenter({
  lead,
  secondary,
  unsaved,
  saveShortcut,
  onSave,
  onRestore,
}: {
  lead: EditorFooterAction;
  secondary?: EditorFooterAction;
  /** Edits not saved yet: Save (and Restore) show. */
  unsaved: boolean;
  saveShortcut?: string;
  onSave: () => void;
  onRestore?: () => void;
}) {
  return (
    <>
      <Divider />
      <div className={styles.footer}>
        <Button variant="flat" shortcut={lead.shortcut} onClick={lead.onClick}>
          {lead.label}
        </Button>
        <span className={styles.start} />
        {secondary && (
          <Button
            variant={unsaved ? 'flat' : 'default'}
            shortcut={secondary.shortcut}
            onClick={secondary.onClick}
          >
            {secondary.label}
          </Button>
        )}
        {unsaved && (
          <>
            {onRestore && (
              <Button variant="flat" onClick={onRestore}>
                Restore
              </Button>
            )}
            <Button variant="primary" shortcut={saveShortcut} onClick={onSave}>
              Save
            </Button>
          </>
        )}
      </div>
    </>
  );
}
