import { Button, Dialog, Text } from '../primitives';
import styles from './ClearDataConfirmPresenter.module.css';

/**
 * Clear data's second step, when anything only this computer has is ticked:
 * what will be gone for good, by name, before anything is cleared.
 */
export function ClearDataConfirmPresenter({
  permanent,
  others,
  confirmLabel,
  onBack,
  onConfirm,
  onCancel,
}: {
  /** What can't be undone, by label. */
  permanent: string[];
  /** How many Jira copies are cleared too (they download again). */
  others: number;
  /** "Clear 6 items". */
  confirmLabel: string;
  onBack: () => void;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Dialog
      testId="clear-data-confirm"
      title="This can’t be undone"
      closable
      centered
      open
      onDismiss={onCancel}
      footer={
        <>
          <Button
            testId="clear-data-confirm-back"
            variant="flat"
            onClick={onBack}
          >
            Back
          </Button>
          <Button
            testId="clear-data-confirm-clear"
            variant="danger"
            onClick={onConfirm}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <Text testId="clear-data-confirm-intro" variant="detailMuted">
        These exist only on this computer. Once cleared, they’re gone for good:
      </Text>
      <ul className={styles.list}>
        {permanent.map((label) => (
          <li key={label}>
            <Text
              testId={{ id: 'clear-data-confirm-item', 'data-label': label }}
              variant="body"
            >
              {label}
            </Text>
          </li>
        ))}
      </ul>
      {others > 0 && (
        <Text testId="clear-data-confirm-others" variant="detailMuted">
          {others === 1
            ? 'The Jira copy you ticked downloads again on the next sync.'
            : `The ${others} Jira copies you ticked download again on the next sync.`}
        </Text>
      )}
    </Dialog>
  );
}
