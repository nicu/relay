import type { ReactNode } from 'react';
import styles from './TextField.module.css';

interface TextFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: 'text' | 'password' | 'date' | 'time';
  placeholder?: string;
  /** Monospace value, for ids, keys and tokens. */
  mono?: boolean;
  autoFocus?: boolean;
  autoComplete?: string;
  /** Several lines that grow with the text (a recipe's prompt): `rows` is the least. */
  multiline?: boolean;
  rows?: number;
}

/** Labelled 28px input on an inset well. */
export function TextField({
  label,
  value,
  onChange,
  type = 'text',
  placeholder,
  mono,
  autoFocus,
  autoComplete = 'off',
  multiline,
  rows = 4,
}: TextFieldProps) {
  if (multiline) {
    return (
      <label className={styles.field}>
        <span className={styles.label}>{label}</span>
        <textarea
          className={`${styles.input} ${styles.area}${mono ? ` ${styles.mono}` : ''}`}
          value={value}
          rows={rows}
          placeholder={placeholder}
          autoFocus={autoFocus}
          data-autofocus={autoFocus || undefined}
          spellCheck
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    );
  }
  return (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input
        className={mono ? `${styles.input} ${styles.mono}` : styles.input}
        type={type}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        // A floating panel focuses it once it's open (`Floating`).
        data-autofocus={autoFocus || undefined}
        autoComplete={autoComplete}
        spellCheck={false}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

/** A label over a control that isn't typed into (a picker's button), as `TextField`'s. */
export function FormField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <span className={styles.label}>{label}</span>
      {children}
    </div>
  );
}
