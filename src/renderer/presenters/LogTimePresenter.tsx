import type { KeyboardEvent, ReactNode } from 'react';
import type { WorklogFormValues } from '../../shared/worklog-form';
import { Button, Dialog, Text, TextField } from '../primitives';
import styles from './LogTimePresenter.module.css';
import { WorklogFieldsPresenter } from './WorklogFieldsPresenter';

export type LogTimeValues = WorklogFormValues;

/** Log time on an issue, change a worklog, or accept a draft: (its issue,) how long, when, and a note. */
export function LogTimePresenter({
  title,
  subject,
  issueTitle,
  values,
  error,
  submitLabel,
  deleteLabel = 'Delete',
  onChange,
  onSubmit,
  onDelete,
  onCancel,
}: {
  /** "Log time", "Edit worklog" (its issue is the `subject`). */
  title: string;
  /** The issue it's about, after the title (`IssueSubjectContainer`). */
  subject?: ReactNode;
  issueTitle?: string;
  values: LogTimeValues;
  /** Why it can't be saved as typed. */
  error?: string;
  submitLabel: string;
  /** The delete button's words: Delete a worklog, Discard a draft. */
  deleteLabel?: string;
  onChange: (change: Partial<LogTimeValues>) => void;
  onSubmit: () => void;
  /** Set when editing: deletes the worklog. */
  onDelete?: () => void;
  onCancel: () => void;
}) {
  // Enter in any field saves, as the primary button would.
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    event.preventDefault();
    onSubmit();
  };
  return (
    <Dialog
      testId="log-time"
      title={title}
      subject={subject}
      meta={issueTitle}
      onDismiss={onCancel}
      footer={
        <>
          {onDelete && (
            <Button testId="log-time-delete" variant="flat" onClick={onDelete}>
              {deleteLabel}
            </Button>
          )}
          <span className={styles.start} />
          <Button testId="log-time-cancel" variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button testId="log-time-submit" variant="primary" onClick={onSubmit}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className={styles.form} onKeyDown={onKeyDown}>
        {values.issue !== undefined && (
          <TextField
            testId="log-time-issue"
            label="Issue"
            value={values.issue}
            placeholder="PAY-12"
            autoFocus={values.issue === ''}
            onChange={(issue) => onChange({ issue })}
          />
        )}
        <WorklogFieldsPresenter
          values={values}
          autoFocus={values.issue !== ''}
          onChange={onChange}
        />
        {error && (
          <Text testId="log-time-error" variant="error">
            {error}
          </Text>
        )}
      </div>
    </Dialog>
  );
}
