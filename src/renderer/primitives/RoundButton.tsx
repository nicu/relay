import { Icon, type IconName } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './RoundButton.module.css';

interface RoundButtonProps {
  testId?: TestId;
  icon: Extract<IconName, `round-${string}`>;
  label: string;
  onClick?: () => void;
}

/** GNOME / libadwaita style circular window button. */
export function RoundButton({
  testId,
  icon,
  label,
  onClick,
}: RoundButtonProps) {
  return (
    <button
      {...testAttrs(testId, 'button', label)}
      type="button"
      className={styles.button}
      aria-label={label}
      data-tooltip={label}
      onClick={onClick}
    >
      <Icon name={icon} size="sm" />
    </button>
  );
}
