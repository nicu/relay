import type { ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import styles from './SearchField.module.css';

type SearchFieldProps = {
  label: string;
  placeholder: string;
  trailing?: ReactNode;
} & (
  | {
      ref?: Ref<HTMLInputElement>;
      value: string;
      onChange: (value: string) => void;
      onActivate?: never;
    }
  | {
      /** A button that looks like the field and opens the real search. */
      onActivate: () => void;
      ref?: never;
      value?: never;
      onChange?: never;
    }
);

/** Inset 28px search well with a leading magnifier and optional trailing hint. */
export function SearchField({
  ref,
  label,
  placeholder,
  value,
  onChange,
  onActivate,
  trailing,
}: SearchFieldProps) {
  if (onActivate) {
    return (
      <button
        type="button"
        className={`${styles.field} ${styles.trigger}`}
        aria-label={label}
        aria-haspopup="dialog"
        onClick={onActivate}
      >
        <Icon name="search" size="search" />
        <span className={styles.placeholder}>{placeholder}</span>
        {trailing}
      </button>
    );
  }
  return (
    <label className={styles.field}>
      <Icon name="search" size="search" />
      <input
        ref={ref}
        type="text"
        className={styles.input}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        spellCheck={false}
      />
      {trailing}
    </label>
  );
}
