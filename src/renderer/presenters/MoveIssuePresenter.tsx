import type { KeyboardEvent, ReactNode } from 'react';
import type { WorklogFormValues } from '../../shared/worklog-form';
import {
  Button,
  Dialog,
  FormField,
  Notice,
  Text,
  TextField,
} from '../primitives';
import styles from './MoveIssuePresenter.module.css';
import { WorklogFieldsPresenter } from './WorklogFieldsPresenter';

/** One field the move asks for, as the dialog shows it. */
export interface MoveFieldView {
  id: string;
  name: string;
  /** A typed field: how; a picked one gives `pick`. */
  input?: 'text' | 'paragraph' | 'number' | 'date';
  value?: string;
  /** An option field's picker (a button dropping its options). */
  pick?: ReactNode;
}

/**
 * Moving an issue to a status whose screen wants something: the fields Jira
 * requires, then Log work (required, or optional when the screen has it).
 * Fields the app can't fill are named, with Open in Jira to move it there.
 */
export function MoveIssuePresenter({
  title,
  issueTitle,
  refusal,
  noTests,
  fields,
  unfillable,
  worklog,
  error,
  onField,
  onWorklog,
  onSubmit,
  onCancel,
  onOpenInJira,
}: {
  /** "Move PAY-12 to Code Review". */
  title: string;
  issueTitle?: string;
  /** Why Jira turned the move down before, when it did. */
  refusal?: string;
  /**
   * Into testing, though its commits changed no test file: the evidence,
   * and the move is Move anyway.
   */
  noTests?: string;
  fields: MoveFieldView[];
  /** The names of required fields only Jira can fill (a person, a cascade). */
  unfillable: string[];
  /** Log work, when the move takes it. */
  worklog?: { values: WorklogFormValues; required: boolean };
  error?: string;
  onField: (id: string, value: string) => void;
  onWorklog: (change: Partial<WorklogFormValues>) => void;
  onSubmit: () => void;
  onCancel: () => void;
  onOpenInJira: () => void;
}) {
  // Enter in a line saves, as the primary button would; a paragraph keeps it.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    if (
      event.target instanceof HTMLTextAreaElement &&
      !(event.metaKey || event.ctrlKey)
    )
      return;
    event.preventDefault();
    onSubmit();
  };
  const blocked = unfillable.length > 0;
  return (
    <Dialog
      testId="move-issue"
      title={title}
      meta={issueTitle}
      onDismiss={onCancel}
      footer={
        <>
          <Button testId="move-issue-cancel" variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            testId="move-issue-submit"
            variant="primary"
            disabled={blocked}
            onClick={onSubmit}
          >
            {worklog?.required
              ? 'Log work and move'
              : noTests
                ? 'Move anyway'
                : 'Move'}
          </Button>
        </>
      }
    >
      <div className={styles.form} onKeyDown={onKeyDown}>
        {refusal && (
          <Notice testId="move-issue-refusal" tone="warning">
            {refusal}
          </Notice>
        )}
        {noTests && (
          <Notice testId="move-issue-no-tests" tone="warning">
            {noTests}
          </Notice>
        )}
        {blocked && (
          <Notice
            testId="move-issue-unfillable"
            tone="warning"
            actions={
              <Button
                testId="move-issue-open-in-jira"
                size="xs"
                onClick={onOpenInJira}
              >
                Open in Jira
              </Button>
            }
          >
            {`Jira also wants ${unfillable.join(', ')}, which Relay can’t fill: move it in Jira.`}
          </Notice>
        )}
        {fields.map((field, index) =>
          field.pick ? (
            <FormField
              testId={{ id: 'move-issue-field', 'data-field-id': field.id }}
              key={field.id}
              label={field.name}
            >
              {field.pick}
            </FormField>
          ) : (
            <TextField
              testId={{ id: 'move-issue-field', 'data-field-id': field.id }}
              key={field.id}
              label={field.name}
              type={field.input === 'date' ? 'date' : 'text'}
              multiline={field.input === 'paragraph'}
              rows={3}
              value={field.value ?? ''}
              autoFocus={index === 0}
              onChange={(value) => onField(field.id, value)}
            />
          ),
        )}
        {worklog && (
          <section className={styles.worklog}>
            <Text testId="move-issue-worklog-heading" variant="heading">
              {worklog.required ? 'Log work' : 'Log work (optional)'}
            </Text>
            <WorklogFieldsPresenter
              values={worklog.values}
              autoFocus={fields.length === 0 || !!fields[0]?.pick}
              onChange={onWorklog}
            />
          </section>
        )}
        {error && (
          <Text testId="move-issue-error" variant="error">
            {error}
          </Text>
        )}
      </div>
    </Dialog>
  );
}
