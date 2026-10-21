import type { ReactNode } from 'react';
import { Button, Dialog } from '../primitives';
import styles from './RuleFromEventPresenter.module.css';

interface RuleFromEventPresenterProps {
  /** The rule editor (`RuleFormContainer`) over the draft. */
  form: ReactNode;
  canCreate: boolean;
  onCancel: () => void;
  onCreate: () => void;
}

/** "Hide changes like this": the rule editor in a dialog, and Create. */
export function RuleFromEventPresenter({
  form,
  canCreate,
  onCancel,
  onCreate,
}: RuleFromEventPresenterProps) {
  return (
    <Dialog
      title="Hide changes like this"
      onDismiss={onCancel}
      footer={
        <>
          <span className={styles.start} />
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
