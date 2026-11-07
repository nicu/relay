import { NavRow, type IconName } from '../primitives';
import styles from './NavListPresenter.module.css';

export interface NavListItem {
  id: string;
  label: string;
  icon: IconName;
  badge?: number;
  trailing?: string;
  /** The keys that open it, drawn at the label's size. */
  shortcut?: string;
}

interface NavListPresenterProps {
  items: NavListItem[];
  activeId: string;
  compact: boolean;
  onSelect: (id: string) => void;
}

export function NavListPresenter({
  items,
  activeId,
  compact,
  onSelect,
}: NavListPresenterProps) {
  return (
    <div className={styles.list}>
      {items.map((item) => (
        <NavRow
          testId={{ id: 'nav-row', 'data-item-id': item.id }}
          key={item.id}
          icon={item.icon}
          label={item.label}
          badge={item.badge}
          trailing={item.trailing}
          shortcut={item.shortcut}
          active={item.id === activeId}
          compact={compact}
          onSelect={() => onSelect(item.id)}
        />
      ))}
    </div>
  );
}
