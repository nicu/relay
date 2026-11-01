import type { ReactNode } from 'react';
import { Icon } from './Icon';
import { testAttrs, type TestId } from './testId';
import styles from './Chip.module.css';

interface ChipProps {
  testId?: TestId;
  selected: boolean;
  onToggle: () => void;
  children: ReactNode;
  /** Its element's id (a menu dropping from it). */
  id?: string;
  /** The keyboard is on it while focus stays elsewhere (⌘P's Tab). */
  active?: boolean;
  /** Selected with a value: an × says a click takes it off. */
  removable?: boolean;
}

/** A toggle pill in a set of options (display properties). */
export function Chip({
  testId,
  selected,
  onToggle,
  children,
  id,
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
      {...testAttrs(testId, 'chip', children)}
      type="button"
      id={id}
      aria-pressed={selected}
      className={className}
      onClick={onToggle}
    >
      {children}
      {removable && <Icon name="close" size="sm" />}
    </button>
  );
}
