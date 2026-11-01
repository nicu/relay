import type { ReactNode } from 'react';
import { Button } from '../primitives';
import styles from './TextEditPresenter.module.css';

/**
 * Rich text edited in place (a description, a comment): the editor over
 * Cancel and Save. ⌘↵ saves, Esc cancels (the editor's own keys).
 */
export function TextEditPresenter({
  editor,
  saveShortcut,
  onSave,
  onCancel,
}: {
  /** A `RichTextEditor`. */
  editor: ReactNode;
  saveShortcut?: string;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={styles.edit}>
      {editor}
      <span className={styles.actions}>
        <Button
          testId="text-edit-cancel"
          size="xs"
          variant="flat"
          onClick={onCancel}
        >
          Cancel
        </Button>
        <Button
          testId="text-edit-save"
          size="xs"
          variant="primary"
          shortcut={saveShortcut}
          onClick={onSave}
        >
          Save
        </Button>
      </span>
    </div>
  );
}
