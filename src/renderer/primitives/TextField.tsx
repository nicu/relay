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
}: TextFieldProps) {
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
