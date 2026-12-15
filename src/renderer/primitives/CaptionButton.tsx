import { Icon, type IconName } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './CaptionButton.module.css';

interface CaptionButtonProps {
  testId?: TestId;
  icon: Extract<IconName, `caption-${string}`>;
  label: string;
  onClick?: () => void;
  destructive?: boolean;
}

/** Windows 11 caption button: 46px wide, fills the title bar height. */
export function CaptionButton({
  testId,
  icon,
  label,
  onClick,
  destructive,
}: CaptionButtonProps) {
  return (
    <button
      {...testAttrs(testId, 'button', label)}
      type="button"
      className={
        destructive ? `${styles.button} ${styles.close}` : styles.button
      }
      aria-label={label}
      data-tooltip={label}
      onClick={onClick}
    >
      <Icon name={icon} size="xs" />
    </button>
  );
}
