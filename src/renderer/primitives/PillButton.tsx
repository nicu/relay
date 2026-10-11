import { Icon, type IconName } from './Icon';
import styles from './PillButton.module.css';

/** An outlined 26px pill with a leading icon (the rules' "Start from" templates). */
export function PillButton({
  icon = 'plus',
  label,
  onClick,
}: {
  icon?: IconName;
  label: string;
  onClick: () => void;
}) {
  return (
    <button type="button" className={styles.pill} onClick={onClick}>
      <Icon name={icon} size="sm" />
      {label}
    </button>
  );
}
