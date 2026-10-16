import { Button, TextEditor } from '../primitives';
import styles from './TextEditPresenter.module.css';

/**
 * Markdown edited in place (a description, a comment): the editor over
 * Cancel and Save. ⌘↵ saves, Esc cancels.
 */
export function TextEditPresenter({
  label,
  value,
  placeholder,
  saveShortcut,
  onChange,
  onSave,
  onCancel,
}: {
  label: string;
  value: string;
  placeholder?: string;
  saveShortcut?: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={styles.edit}>
      <TextEditor
        label={label}
        value={value}
        placeholder={placeholder}
        onChange={onChange}
        onSave={onSave}
        onCancel={onCancel}
      />
      <span className={styles.actions}>
        <Button size="xs" variant="flat" onClick={onCancel}>
          Cancel
        </Button>
        <Button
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
