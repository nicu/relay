import type { KeyboardEvent, Ref } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './InlineInput.module.css';

interface InlineInputProps {
  testId?: TestId;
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
  testId,
  label,
  value,
  onChange,
  variant = 'field',
  type = variant === 'time' || variant === 'date' ? variant : 'text',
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
      {...testAttrs(testId, 'input', label)}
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
 * A `title` or `pageTitle` edited in place over as many lines as it takes,
 * growing with the text. It stays one paragraph: a newline typed or pasted
 * becomes a space, so the caller's Enter can save. Focused, the caret starts
 * after the text, to carry on typing.
 */
export function InlineInputArea({
  testId,
  label,
  value,
  variant,
  autoFocus,
  onChange,
  onKeyDown,
  onBlur,
}: {
  testId?: TestId;
  label: string;
  value: string;
  variant: 'title' | 'pageTitle';
  autoFocus?: boolean;
  onChange: (value: string) => void;
  onKeyDown?: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onBlur?: () => void;
}) {
  return (
    <textarea
      {...testAttrs(testId, 'input', label)}
      className={`${styles[variant]} ${styles.wrap}`}
      aria-label={label}
      value={value}
      rows={1}
      autoFocus={autoFocus}
      data-autofocus={autoFocus || undefined}
      spellCheck={false}
      autoComplete="off"
      onFocus={(event) => {
        const end = event.currentTarget.value.length;
        event.currentTarget.setSelectionRange(end, end);
      }}
      onChange={(event) => onChange(event.target.value.replace(/\r?\n/g, ' '))}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    />
  );
}

/**
 * What an `InlineInputArea` edits, until it's clicked: the same box and
 * type, the whole text wrapped onto as many lines as it takes.
 */
export function InlineInputText({
  testId,
  label,
  value,
  variant,
  onEdit,
}: {
  testId?: TestId;
  label: string;
  value: string;
  variant: 'title' | 'pageTitle';
  onEdit: () => void;
}) {
  return (
    <button
      {...testAttrs(testId, 'button', label)}
      type="button"
      className={`${styles[variant]} ${styles.wrap} ${styles.text}`}
      aria-label={`${label}: ${value}`}
      onClick={onEdit}
    >
      {value}
    </button>
  );
}
