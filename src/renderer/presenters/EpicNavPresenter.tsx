import type { EpicTone } from '../../shared/workflow';
import { NavRow, Text } from '../primitives';
import styles from './EpicNavPresenter.module.css';

export interface EpicNavItem {
  id: string;
  name: string;
  tone: EpicTone;
  count: number;
}

interface EpicNavPresenterProps {
  heading: string;
  items: EpicNavItem[];
  activeId: string;
  compact: boolean;
  onSelect: (id: string) => void;
}

/** The sidebar's Epics section: swatch, name, issue count. */
export function EpicNavPresenter({
  heading,
  items,
  activeId,
  compact,
  onSelect,
}: EpicNavPresenterProps) {
  if (items.length === 0) return null;
  return (
    <div className={styles.section}>
      {!compact && (
        <span className={styles.heading}>
          <Text variant="sideHeading">{heading}</Text>
        </span>
      )}
      {items.map((item) => (
        <NavRow
          key={item.id}
          swatch={item.tone}
          label={item.name}
          trailing={String(item.count)}
          active={item.id === activeId}
          compact={compact}
          onSelect={() => onSelect(item.id)}
        />
      ))}
    </div>
  );
}
