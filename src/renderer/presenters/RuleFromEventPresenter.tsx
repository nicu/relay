import type { ReactNode } from 'react';
import { Button, Checkbox, Dialog } from '../primitives';
import styles from './RuleFromEventPresenter.module.css';

interface RuleFromEventPresenterProps {
  /** The rule editor (`RuleFormContainer`) over the draft. */
  form: ReactNode;
  apply: boolean;
  onApplyChange: (apply: boolean) => void;
  canCreate: boolean;
  onDryRun: () => void;
  onCancel: () => void;
  onCreate: () => void;
}

/** "Hide changes like this": the rule editor in a dialog, and Create. */
export function RuleFromEventPresenter({
  form,
  apply,
  onApplyChange,
  canCreate,
  onDryRun,
  onCancel,
  onCreate,
}: RuleFromEventPresenterProps) {
  return (
    <Dialog
      title="Hide changes like this"
      onDismiss={onCancel}
      footer={
        <>
          <span className={styles.start}>
            <Checkbox checked={apply} onChange={onApplyChange}>
              Also apply to existing events
            </Checkbox>
          </span>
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
