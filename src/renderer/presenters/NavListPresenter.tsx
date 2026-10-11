import { NavRow, type IconName } from '../primitives';
import styles from './NavListPresenter.module.css';

export interface NavListItem {
  id: string;
  label: string;
  icon: IconName;
  badge?: number;
  trailing?: string;
}

interface NavListPresenterProps {
  items: NavListItem[];
  activeId: string;
  compact: boolean;
  /** False hides badges and trailing counts (Settings → Appearance). */
  showCounts?: boolean;
  onSelect: (id: string) => void;
}

export function NavListPresenter({
  items,
  activeId,
  compact,
  showCounts = true,
  onSelect,
}: NavListPresenterProps) {
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <NavRow
          key={item.id}
          icon={item.icon}
          label={item.label}
          badge={showCounts ? item.badge : undefined}
          trailing={showCounts ? item.trailing : undefined}
          active={item.id === activeId}
          compact={compact}
          onSelect={() => onSelect(item.id)}
        />
      ))}
    </div>
  );
}
