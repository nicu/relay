import { Button, Checkbox, Text } from '../primitives';
import styles from './SaveImpactPresenter.module.css';

/**
 * The stored-changes question (docs/rules.md › Saving: stored changes):
 * "Also changes Inbox now: 3 come in, 1 leaves", the keys in its tooltip.
 * Answered with the Apply to these checkbox beside a Save, or, for a change
 * already made (the Rules page's list actions), with Apply or Dismiss.
 */
export function SaveImpactPresenter({
  text,
  keys,
  apply,
  onApply,
  onDismiss,
}: {
  text: string;
  /** The issue keys that come in and leave, one line each. */
  keys: string;
  /** The checkbox's state and change, answered at Save. */
  apply?: { checked: boolean; onChange: (checked: boolean) => void };
  /** Applies now (a change already saved). */
  onApply?: () => void;
  onDismiss?: () => void;
}) {
  return (
    <span className={styles.question}>
      <span className={styles.text} title={keys}>
        <Text testId="save-impact-text" variant="detailMuted" truncate>
          {text}
        </Text>
      </span>
      {apply && (
        <Checkbox
          testId="save-impact-apply-check"
          checked={apply.checked}
          title={keys}
          onChange={apply.onChange}
        >
          Apply to these
        </Checkbox>
      )}
      {onApply && (
        <Button
          testId="save-impact-apply"
          variant="default"
          title={keys}
          onClick={onApply}
        >
          Apply
        </Button>
      )}
      {onDismiss && (
        <Button testId="save-impact-dismiss" variant="flat" onClick={onDismiss}>
          Dismiss
        </Button>
      )}
    </span>
  );
}
