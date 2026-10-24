import type { ReactNode } from 'react';
import { Icon } from './Icon';
import styles from './Chip.module.css';

interface ChipProps {
  selected: boolean;
  onToggle: () => void;
  children: ReactNode;
  /** The keyboard is on it while focus stays elsewhere (⌘P's Tab). */
  active?: boolean;
  /** Selected with a value: an × says a click takes it off. */
  removable?: boolean;
}

/** A toggle pill in a set of options (display properties). */
export function Chip({
  selected,
  onToggle,
  children,
  active = false,
  removable = false,
}: ChipProps) {
  const className = [
    styles.chip,
    selected && styles.on,
    active && styles.active,
  ]
    .filter(Boolean)
    .join(' ');
  return (
    <button
      type="button"
      aria-pressed={selected}
      className={className}
      onClick={onToggle}
    >
      {children}
      {removable && <Icon name="close" size="sm" />}
    </button>
  );
}
