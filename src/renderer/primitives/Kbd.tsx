import type { ReactNode } from 'react';
import styles from './Kbd.module.css';

interface KbdProps {
  /**
   * `outline`: a hairline key hint (title bar, key strip). `cap`: one 18px
   * key cap on a soft fill (command palette).
   */
  variant?: 'outline' | 'cap';
  children: ReactNode;
}

export function Kbd({ variant = 'outline', children }: KbdProps) {
  return (
    <kbd className={variant === 'cap' ? styles.cap : styles.kbd}>
      {children}
    </kbd>
  );
}
