import { Icon, type IconName } from './Icon';
import styles from './RoundButton.module.css';

interface RoundButtonProps {
  icon: Extract<IconName, `round-${string}`>;
  label: string;
  onClick?: () => void;
}

/** GNOME / libadwaita style circular window button. */
export function RoundButton({ icon, label, onClick }: RoundButtonProps) {
  return (
    <button
      type="button"
      className={styles.button}
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <Icon name={icon} size="sm" />
    </button>
  );
}
