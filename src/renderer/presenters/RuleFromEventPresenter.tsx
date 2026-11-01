import type { ReactNode } from 'react';
import { Button, Dialog } from '../primitives';
import styles from './RuleFromEventPresenter.module.css';

interface RuleFromEventPresenterProps {
  /** "Hide changes like this", "Notify me when…". */
  title: string;
  /** The rule editor (`RuleFormContainer`) over the draft. */
  form: ReactNode;
  canCreate: boolean;
  /** The stored-changes question (`SaveImpactPresenter`), when something would move. */
  question?: ReactNode;
  onCancel: () => void;
  onCreate: () => void;
}

/**
 * "Hide changes like this", "Notify me when…": the rule editor in a dialog,
 * and Create.
 */
export function RuleFromEventPresenter({
  title,
  form,
  canCreate,
  question,
  onCancel,
  onCreate,
}: RuleFromEventPresenterProps) {
  return (
    <Dialog
      testId="rule-from-event"
      title={title}
      onDismiss={onCancel}
      footer={
        <>
          <span className={styles.start}>{question}</span>
          <Button
            testId="rule-from-event-cancel"
            variant="flat"
            onClick={onCancel}
          >
            Cancel
          </Button>
          <Button
            testId="rule-from-event-create"
            variant="primary"
            disabled={!canCreate}
            onClick={onCreate}
          >
            Create rule
          </Button>
        </>
      }
    >
      <div className={styles.form}>{form}</div>
    </Dialog>
  );
}
