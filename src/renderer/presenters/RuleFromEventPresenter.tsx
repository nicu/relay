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
  onDryRun: () => void;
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
  onDryRun,
  onCancel,
  onCreate,
}: RuleFromEventPresenterProps) {
  return (
    <Dialog
      title={title}
      onDismiss={onCancel}
      footer={
        <>
          <span className={styles.start}>{question}</span>
          <Button variant="flat" onClick={onDryRun}>
            Dry run
          </Button>
          <Button variant="flat" onClick={onCancel}>
            Cancel
          </Button>
          <Button variant="primary" disabled={!canCreate} onClick={onCreate}>
            Create rule
          </Button>
        </>
      }
    >
      <div className={styles.form}>{form}</div>
    </Dialog>
  );
}
