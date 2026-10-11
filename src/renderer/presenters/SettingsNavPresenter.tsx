import { SettingsNavItem, Text, type IconName } from '../primitives';
import styles from './SettingsNavPresenter.module.css';

export interface SettingsNavEntry {
  id: string;
  label: string;
  icon: IconName;
  /** Search hits in this section; absent when not searching. */
  hits?: number;
  /** Searching, and nothing here matches. */
  dimmed?: boolean;
}

/** The Settings sections, grouped (App, Jira, Assistant, Data). */
export function SettingsNavPresenter({
  groups,
  activeId,
  onSelect,
}: {
  groups: { name: string; items: SettingsNavEntry[] }[];
  /** The section shown; none while searching. */
  activeId?: string;
  onSelect: (id: string) => void;
}) {
  return (
    <>
      {groups.map((group) => (
        <div key={group.name} className={styles.group}>
          <span className={styles.heading}>
            <Text variant="sideHeading">{group.name}</Text>
          </span>
          {group.items.map((item) => (
            <SettingsNavItem
              key={item.id}
              icon={item.icon}
              label={item.label}
              hits={item.hits}
              dimmed={item.dimmed}
              active={item.id === activeId}
              onSelect={() => onSelect(item.id)}
            />
          ))}
        </div>
      ))}
    </>
  );
}
