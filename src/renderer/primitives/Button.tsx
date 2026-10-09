import type { ReactNode } from 'react';
import styles from './Button.module.css';

interface ButtonProps {
  /** `primary`: the one main action. `default`: secondary. `flat`: quiet. */
  variant?: 'primary' | 'default' | 'flat';
  /** `sm`: 26px toolbar control. `md`: 28px dialog control. */
  size?: 'sm' | 'md';
  type?: 'button' | 'submit';
  disabled?: boolean;
  onClick?: () => void;
  children: ReactNode;
}

export function Button({
  variant = 'default',
  size = 'sm',
  type = 'button',
  disabled,
  onClick,
  children,
}: ButtonProps) {
  return (
    <button
      type={type}
      className={`${styles.button} ${styles[variant]} ${styles[size]}`}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
