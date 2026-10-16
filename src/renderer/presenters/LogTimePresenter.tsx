import type { KeyboardEvent } from 'react';
import { Button, Dialog, Text, TextField } from '../primitives';
import styles from './LogTimePresenter.module.css';

export interface LogTimeValues {
  /** As typed: `1h 30m`, `90m`, `1:30`. */
  duration: string;
  /** `YYYY-MM-DD`. */
  date: string;
  /** `HH:MM`. */
  time: string;
  comment: string;
}

/** Log time on an issue, or change a worklog: how long, when, and a note. */
export function LogTimePresenter({
  title,
  issueTitle,
  values,
  error,
  submitLabel,
  onChange,
  onSubmit,
  onDelete,
  onCancel,
}: {
  /** "Log time on ONE-12", "Edit worklog on ONE-12". */
  title: string;
  issueTitle?: string;
  values: LogTimeValues;
  /** Why it can't be saved as typed. */
  error?: string;
  submitLabel: string;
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
      title={title}
      meta={issueTitle}
      onDismiss={onCancel}
      footer={
        <>
          {onDelete && (
            <Button variant="flat" onClick={onDelete}>
              Delete
            </Button>
          )}
          <span className={styles.start} />
          <Button variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" onClick={onSubmit}>
            {submitLabel}
          </Button>
        </>
      }
    >
      <div className={styles.form} onKeyDown={onKeyDown}>
        <TextField
          label="Time spent"
          value={values.duration}
          placeholder="1h 30m"
          autoFocus
          onChange={(duration) => onChange({ duration })}
        />
        <div className={styles.when}>
          <TextField
            label="Date"
            type="date"
            value={values.date}
            onChange={(date) => onChange({ date })}
          />
          <TextField
            label="Started at"
            type="time"
            value={values.time}
            onChange={(time) => onChange({ time })}
          />
        </div>
        <TextField
          label="Comment"
          value={values.comment}
          placeholder="What you worked on (optional)"
          onChange={(comment) => onChange({ comment })}
        />
        {error && <Text variant="error">{error}</Text>}
      </div>
    </Dialog>
  );
}
