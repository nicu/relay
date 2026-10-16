import type { KeyboardEvent } from 'react';
import styles from './TextEditor.module.css';

/**
 * Longer text edited in place (an issue's description, as Markdown): a
 * well that grows with its text. ⌘↵ (Ctrl+↵) saves, Esc cancels.
 */
export function TextEditor({
  label,
  value,
  placeholder,
  onChange,
  onSave,
  onCancel,
}: {
  label: string;
  value: string;
  placeholder?: string;
  onChange: (value: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      onCancel();
    } else if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      event.stopPropagation();
      onSave();
    }
  };
  return (
    <textarea
      className={styles.editor}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      autoFocus
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
    />
  );
}
