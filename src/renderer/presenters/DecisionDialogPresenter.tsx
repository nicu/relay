import type { KeyboardEvent, ReactNode } from 'react';
import { Button, Dialog, Text, TextField } from '../primitives';
import styles from './DecisionDialogPresenter.module.css';

/**
 * A decision to record on an epic, or one recorded, to edit
 * (docs/plans/decision-record.md): its words, its day, and a line saying
 * who decided and where; Cancel and Save. ⌘↵ saves from the words; Esc
 * closes, keeping nothing.
 */
export function DecisionDialogPresenter({
  title,
  subject,
  text,
  day,
  about,
  error,
  saveLabel,
  saveShortcut,
  onText,
  onDay,
  onSave,
  onCancel,
}: {
  /** "Record decision" (its epic is the `subject`). */
  title: string;
  /** The issue it's about, after the title (`IssueSubjectContainer`). */
  subject?: ReactNode;
  text: string;
  /** `2026-11-12`. */
  day: string;
  /** "Ana Pop · Comment on PAY-12": who decided and where. */
  about?: ReactNode;
  error?: string;
  saveLabel: string;
  saveShortcut: string;
  onText: (text: string) => void;
  onDay: (day: string) => void;
  onSave: () => void;
  onCancel: () => void;
}) {
  const canSave = text.trim().length > 0;
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Enter' || event.nativeEvent.isComposing) return;
    // The words keep ↵ for a new line; ⌘↵ saves there.
    if (
      event.target instanceof HTMLTextAreaElement &&
      !(event.metaKey || event.ctrlKey)
    )
      return;
    event.preventDefault();
    if (canSave) onSave();
  };
  return (
    <Dialog
      testId="decision-dialog"
      title={title}
      subject={subject}
      closable
      onDismiss={onCancel}
      footer={
        <>
          <Button testId="decision-cancel" variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button
            testId="decision-save"
            variant="primary"
            disabled={!canSave}
            title={saveShortcut}
            onClick={onSave}
          >
            {saveLabel}
          </Button>
        </>
      }
    >
      <div className={styles.form} onKeyDown={onKeyDown}>
        <TextField
          testId="decision-text"
          label="What was decided"
          value={text}
          onChange={onText}
          multiline
          rows={3}
          autoFocus
        />
        <TextField
          testId="decision-day"
          label="Decided on"
          type="date"
          value={day}
          onChange={onDay}
        />
        {about && (
          <Text testId="decision-about" variant="detailMuted">
            <span className={styles.about}>{about}</span>
          </Text>
        )}
        {error && (
          <Text testId="decision-error" variant="error">
            {error}
          </Text>
        )}
      </div>
    </Dialog>
  );
}
