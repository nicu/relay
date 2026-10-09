import type { ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import styles from './SearchField.module.css';

interface SearchFieldProps {
  ref?: Ref<HTMLInputElement>;
  label: string;
  placeholder: string;
  value: string;
  onChange: (value: string) => void;
  trailing?: ReactNode;
}

/** Inset 28px search well with a leading magnifier and optional trailing hint. */
export function SearchField({
  ref,
  label,
  placeholder,
  value,
  onChange,
  trailing,
}: SearchFieldProps) {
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
        onChange={(event) => onChange(event.target.value)}
        spellCheck={false}
      />
      {trailing}
    </label>
  );
}
