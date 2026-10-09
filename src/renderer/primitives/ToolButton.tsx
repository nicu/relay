import type { MouseEvent } from 'react';
import { Icon, type IconName } from './Icon';
import styles from './ToolButton.module.css';

interface ToolButtonProps {
  icon: IconName;
  label: string;
  onClick?: (event: MouseEvent<HTMLButtonElement>) => void;
  disabled?: boolean;
  pressed?: boolean;
}

/** Borderless 30×28 icon button used in the title bar and toolbars. */
export function ToolButton({
  icon,
  label,
  onClick,
  disabled,
  pressed,
}: ToolButtonProps) {
  return (
    <button
      type="button"
      className={styles.button}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      onClick={onClick}
      disabled={disabled}
    >
      <Icon name={icon} size={icon === 'menu' ? 'md' : 'lg'} />
    </button>
  );
}
