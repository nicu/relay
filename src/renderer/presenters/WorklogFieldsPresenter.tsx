import type { WorklogFormValues } from '../../shared/worklog-form';
import { TextField } from '../primitives';
import styles from './WorklogFieldsPresenter.module.css';

/** A worklog's fields: how long, when it started, and a note. */
export function WorklogFieldsPresenter({
  values,
  autoFocus,
  onChange,
}: {
  values: WorklogFormValues;
  /** Focus Time spent as it shows. */
  autoFocus?: boolean;
  onChange: (change: Partial<WorklogFormValues>) => void;
}) {
  return (
    <>
      <TextField
        testId="worklog-fields-duration"
        label="Time spent"
        value={values.duration}
        placeholder="1h 30m"
        autoFocus={autoFocus}
        onChange={(duration) => onChange({ duration })}
      />
      <div className={styles.when}>
        <TextField
          testId="worklog-fields-date"
          label="Date"
          type="date"
          value={values.date}
          onChange={(date) => onChange({ date })}
        />
        <TextField
          testId="worklog-fields-time"
          label="Started at"
          type="time"
          value={values.time}
          onChange={(time) => onChange({ time })}
        />
      </div>
      <TextField
        testId="worklog-fields-comment"
        label="Comment"
        value={values.comment}
        placeholder="What you worked on (optional)"
        onChange={(comment) => onChange({ comment })}
      />
    </>
  );
}
