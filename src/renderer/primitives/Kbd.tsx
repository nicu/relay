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
  /** Its key is held down now (a tooltip's shortcut, lighting as it's pressed). */
  lit?: boolean;
  children: ReactNode;
}

export function Kbd({ testId, variant = 'outline', lit, children }: KbdProps) {
  return (
    <kbd
      {...testAttrs(testId)}
      className={variant === 'cap' ? styles.cap : styles.kbd}
      data-lit={lit || undefined}
    >
      {children}
    </kbd>
  );
}
