import type { KeyboardEvent, Ref } from 'react';
import styles from './InlineInput.module.css';

interface InlineInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** `title`: a heading edited in place. `field`: a 26px input on a well. */
  variant?: 'title' | 'field';
  type?: 'text' | 'number' | 'time';
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
}

/** An unlabelled input: a name edited in place, or a compact popover field. */
export function InlineInput({
  label,
  value,
  onChange,
  variant = 'field',
  type = 'text',
  placeholder,
  autoFocus,
  inputRef,
  onKeyDown,
  onBlur,
}: InlineInputProps) {
  return (
    <input
      ref={inputRef}
      className={styles[variant]}
      aria-label={label}
      type={type}
      value={value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    />
  );
}
