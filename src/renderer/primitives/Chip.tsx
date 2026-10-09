import type { ReactNode } from 'react';
import styles from './Chip.module.css';

interface ChipProps {
  selected: boolean;
  onToggle: () => void;
  children: ReactNode;
}

/** A toggle pill in a set of options (display properties). */
export function Chip({ selected, onToggle, children }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={selected ? `${styles.chip} ${styles.on}` : styles.chip}
      onClick={onToggle}
    >
      {children}
    </button>
  );
}
