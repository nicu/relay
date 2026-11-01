import { testAttrs, type TestId } from './testId';
import styles from './Switch.module.css';

interface SwitchProps {
  testId?: TestId;
  checked: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}

/** On/off toggle; accent track when on. */
export function Switch({ testId, checked, label, onChange }: SwitchProps) {
  return (
    <button
      {...testAttrs(testId, 'switch', label)}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={checked ? `${styles.track} ${styles.on}` : styles.track}
      onClick={() => onChange(!checked)}
    >
      <span className={styles.knob} />
    </button>
  );
}
