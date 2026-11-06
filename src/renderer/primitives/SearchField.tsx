import type { KeyboardEvent, ReactNode, Ref } from 'react';
import { Icon } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './SearchField.module.css';

type SearchFieldProps = {
  testId?: TestId;
  label: string;
  placeholder: string;
  trailing?: ReactNode;
  /** What's typed is code (JQL): in the mono face. */
  mono?: boolean;
} & (
  | {
      ref?: Ref<HTMLInputElement>;
      value: string;
      onChange: (value: string) => void;
      onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
      /**
       * Keys pressed are captured by `onKeyDown`, not typed: read-only, and
       * marked so Settings and the window keymap leave them alone.
       */
      recording?: boolean;
      onActivate?: never;
    }
  | {
      /** A button that looks like the field and opens the real search. */
      onActivate: () => void;
      ref?: never;
      value?: never;
      onChange?: never;
      onKeyDown?: never;
      recording?: never;
    }
);

/** Inset 28px search well with a leading magnifier and optional trailing hint. */
export function SearchField({
  testId,
  ref,
  label,
  placeholder,
  value,
  onChange,
  onKeyDown,
  recording,
  onActivate,
  trailing,
  mono,
}: SearchFieldProps) {
  if (onActivate) {
    return (
      <button
        {...testAttrs(testId, 'button', label)}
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
        {...testAttrs(testId, 'input', label)}
        ref={ref}
        type="text"
        className={`${styles.input}${mono ? ` ${styles.mono}` : ''}`}
        aria-label={label}
        placeholder={placeholder}
        value={value}
        onChange={(event) => onChange?.(event.target.value)}
        onKeyDown={onKeyDown}
        readOnly={recording}
        data-recording={recording || undefined}
        spellCheck={false}
      />
      {trailing}
    </label>
  );
}
