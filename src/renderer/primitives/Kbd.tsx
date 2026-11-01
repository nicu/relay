import type { ReactNode } from 'react';
import { testAttrs, type TestId } from './testId';
import styles from './Kbd.module.css';

interface KbdProps {
  testId?: TestId;
  /**
   * `outline`: a hairline key hint (title bar, key strip). `cap`: one 18px
   * key cap on a soft fill (command palette).
   */
  variant?: 'outline' | 'cap';
  children: ReactNode;
}

export function Kbd({ testId, variant = 'outline', children }: KbdProps) {
  return (
    <kbd
      {...testAttrs(testId)}
      className={variant === 'cap' ? styles.cap : styles.kbd}
    >
      {children}
    </kbd>
  );
}
