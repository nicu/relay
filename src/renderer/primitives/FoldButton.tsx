import type { ReactNode } from 'react';
import { Disclosure } from './Disclosure';
import styles from './FoldButton.module.css';

/** A quiet full-width line that folds content away: `› 3 hidden changes`. */
export function FoldButton({
  expanded,
  onToggle,
  children,
}: {
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      className={styles.fold}
      aria-expanded={expanded}
      onClick={onToggle}
    >
      <Disclosure expanded={expanded} />
      <span>{children}</span>
    </button>
  );
}
