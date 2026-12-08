import { NavHeading, NavRow, type IconName } from '../primitives';
import styles from './SettingsNavPresenter.module.css';

export interface SettingsNavEntry {
  id: string;
  label: string;
  icon: IconName;
}

/** The Settings sections, grouped (App, Work, Connections, Data): the settings sidebar. */
export function SettingsNavPresenter({
  groups,
  activeId,
  compact,
  onSelect,
}: {
  groups: { name: string; items: SettingsNavEntry[] }[];
  /** The section shown. */
  activeId?: string;
  /** The collapsed rail: icons only, no headings. */
  compact?: boolean;
  onSelect: (id: string) => void;
}) {
  return (
    <>
      {groups.map((group) => (
        <div key={group.name} className={styles.group}>
          {!compact && (
            <NavHeading
              testId="settings-nav-heading"
              size="md"
              className={styles.heading}
            >
              {group.name}
            </NavHeading>
          )}
          {group.items.map((item) => (
            <NavRow
              testId={{ id: 'settings-nav-item', 'data-section-id': item.id }}
              key={item.id}
              icon={item.icon}
              label={item.label}
              compact={compact}
              active={item.id === activeId}
              onSelect={() => onSelect(item.id)}
            />
          ))}
        </div>
      ))}
    </>
  );
}
