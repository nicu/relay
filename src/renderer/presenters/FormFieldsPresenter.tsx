import type { KeyboardEvent, ReactNode } from 'react';
import { FormField, Switch, Text, TextField } from '../primitives';
import styles from './FormFieldsPresenter.module.css';

/** One field a dialog asks for, as it's drawn. */
export interface FormFieldView {
  id: string;
  name: string;
  /** A typed field: how; a picked one gives `pick`, a toggle `checked`. */
  input?: 'text' | 'paragraph' | 'number' | 'date';
  value?: string;
  placeholder?: string;
  /** An on / off field. */
  checked?: boolean;
  /** A picker (a button dropping its options, an issue's, someone's). */
  pick?: ReactNode;
  /** Said quietly under it. */
  hint?: string;
  /** Why its answer was refused. */
  error?: string;
}

/**
 * Enter in a line submits, as the primary button would; a paragraph keeps
 * it (⌘↵ submits from one).
 */
export const submitOnEnter =
  (onSubmit: () => void) => (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    if (
      event.target instanceof HTMLTextAreaElement &&
      !(event.metaKey || event.ctrlKey)
    )
      return;
    event.preventDefault();
    onSubmit();
  };

/**
 * A dialog's fields (the move dialog's, a plugin's form): a line, a
 * paragraph or a date as a text field, a toggle as a switch, a picker as
 * given; each with its hint and its error. The first takes focus.
 */
export function FormFieldsPresenter({
  testId,
  fields,
  onField,
  onToggle,
}: {
  /** Each field's test id (`move-issue-field`), with `data-field-id`. */
  testId: string;
  fields: FormFieldView[];
  onField: (id: string, value: string) => void;
  onToggle?: (id: string, on: boolean) => void;
}) {
  return fields.map((field, index) => {
    const id = { id: testId, 'data-field-id': field.id };
    const under = (field.hint || field.error) && (
      <>
        {field.hint && (
          <Text
            testId={{ id: `${testId}-hint`, 'data-field-id': field.id }}
            variant="detailMuted"
          >
            {field.hint}
          </Text>
        )}
        {field.error && (
          <Text
            testId={{ id: `${testId}-error`, 'data-field-id': field.id }}
            variant="error"
          >
            {field.error}
          </Text>
        )}
      </>
    );
    if (field.checked !== undefined) {
      return (
        <div key={field.id} className={styles.field}>
          <span className={styles.toggle}>
            <Text variant="label">{field.name}</Text>
            <Switch
              testId={id}
              label={field.name}
              checked={field.checked}
              onChange={(on) => onToggle?.(field.id, on)}
            />
          </span>
          {under}
        </div>
      );
    }
    if (field.pick) {
      return (
        <div key={field.id} className={styles.field}>
          <FormField testId={id} label={field.name}>
            {field.pick}
          </FormField>
          {under}
        </div>
      );
    }
    return (
      <div key={field.id} className={styles.field}>
        <TextField
          testId={id}
          label={field.name}
          type={field.input === 'date' ? 'date' : 'text'}
          multiline={field.input === 'paragraph'}
          rows={3}
          value={field.value ?? ''}
          placeholder={field.placeholder}
          autoFocus={index === 0}
          onChange={(value) => onField(field.id, value)}
        />
        {under}
      </div>
    );
  });
}
