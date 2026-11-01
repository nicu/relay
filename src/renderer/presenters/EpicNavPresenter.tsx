import type { EpicTone } from '../../shared/workflow';
import { NavHeading, NavRow } from '../primitives';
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
  /** False hides the issue counts (Settings → Appearance). */
  showCounts?: boolean;
  onSelect: (id: string) => void;
}

/** The sidebar's Epics section: swatch, name, issue count. */
export function EpicNavPresenter({
  heading,
  items,
  activeId,
  compact,
  showCounts = true,
  onSelect,
}: EpicNavPresenterProps) {
  if (items.length === 0) return null;
  return (
    <div data-testid="epic-nav" className={styles.section}>
      {!compact && (
        <NavHeading
          testId="epic-nav-heading"
          size="sm"
          className={styles.heading}
        >
          {heading}
        </NavHeading>
      )}
      {items.map((item) => (
        <NavRow
          testId={{ id: 'epic-nav-row', 'data-epic-id': item.id }}
          key={item.id}
          swatch={item.tone}
          label={item.name}
          trailing={showCounts ? String(item.count) : undefined}
          active={item.id === activeId}
          compact={compact}
          onSelect={() => onSelect(item.id)}
        />
      ))}
    </div>
  );
}
