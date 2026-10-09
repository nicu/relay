import { Icon, type IconName } from './Icon';
import styles from './CaptionButton.module.css';

interface CaptionButtonProps {
  icon: Extract<IconName, `caption-${string}`>;
  label: string;
  onClick?: () => void;
  destructive?: boolean;
}

/** Windows 11 caption button: 46px wide, fills the title bar height. */
export function CaptionButton({
  icon,
  label,
  onClick,
  destructive,
}: CaptionButtonProps) {
  return (
    <button
      type="button"
      className={
        destructive ? `${styles.button} ${styles.close}` : styles.button
      }
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} size="xs" />
    </button>
  );
}
