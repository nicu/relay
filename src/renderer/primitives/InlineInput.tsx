import type { KeyboardEvent, Ref } from 'react';
import { showCutText } from './Text';
import styles from './InlineInput.module.css';

interface InlineInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /**
   * `title`: a heading edited in place. `name`: a smaller name edited in
   * place (a settings client). `pageTitle`: an issue page's title, edited
   * in place. `field`: a 26px input on a well. `control`:
   * a 28px, 240px-wide monospace settings field; `number` the same, narrow
   * with tabular figures (the caller parses). `time`: a native `HH:MM` field
   * drawn like a raised settings control; `date` the same for a day, with
   * its calendar button.
   */
  variant?:
    | 'title'
    | 'pageTitle'
    | 'name'
    | 'field'
    | 'control'
    | 'number'
    | 'time'
    | 'date';
  type?: 'text' | 'number' | 'time' | 'date' | 'password';
  /** On-screen keyboard and the range announced (`number`). */
  inputMode?: 'numeric';
  min?: number;
  max?: number;
  placeholder?: string;
  autoFocus?: boolean;
  inputRef?: Ref<HTMLInputElement>;
  onKeyDown?: (event: KeyboardEvent<HTMLInputElement>) => void;
  onBlur?: () => void;
}

/** An unlabelled input: a name edited in place, or a compact field. */
export function InlineInput({
  label,
  value,
  onChange,
  variant = 'field',
  type = variant === 'time' ? 'time' : variant === 'date' ? 'date' : 'text',
  inputMode,
  min,
  max,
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
      aria-valuemin={min}
      aria-valuemax={max}
      type={type}
      inputMode={inputMode}
      value={value}
      placeholder={placeholder}
      autoFocus={autoFocus}
      // A floating panel focuses it once it's open (`Floating`).
      data-autofocus={autoFocus || undefined}
      spellCheck={false}
      autoComplete="off"
      onChange={(event) => onChange(event.target.value)}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    />
  );
}

/**
 * What a `title` or `pageTitle` input edits, until it's clicked: the same
 * box and type, one line cut with an ellipsis (hover shows it all).
 */
export function InlineInputText({
  label,
  value,
  variant,
  onEdit,
}: {
  label: string;
  value: string;
  variant: 'title' | 'pageTitle';
  onEdit: () => void;
}) {
  return (
    <button
      type="button"
      className={`${styles[variant]} ${styles.text}`}
      aria-label={`${label}: ${value}`}
      onMouseEnter={showCutText}
      onClick={onEdit}
    >
      {value}
    </button>
  );
}
