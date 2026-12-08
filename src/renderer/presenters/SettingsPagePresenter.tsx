import type { ReactNode } from 'react';
import { Card, SettingsGroupTitle } from '../primitives';
import styles from './SettingsPagePresenter.module.css';

export interface SettingsPageGroup {
  key: string;
  title?: string;
  /** A quiet note beside the title (`· note`). */
  crumb?: string;
  /** Without a card: the content draws its own (the shortcuts editor). */
  bare?: boolean;
  rows: ReactNode;
}

/** A Settings page's body: each group's card of rows (the title is the layout's header). */
export function SettingsPagePresenter({
  groups,
}: {
  groups: SettingsPageGroup[];
}) {
  return (
    <>
      {groups.map((group) => (
        <section
          data-testid="settings-group"
          data-group-key={group.key}
          key={group.key}
          className={styles.group}
        >
          {group.title && (
            <SettingsGroupTitle
              testId="settings-group-title"
              title={group.title}
              crumb={group.crumb}
            />
          )}
          {group.bare ? group.rows : <Card variant="list">{group.rows}</Card>}
        </section>
      ))}
    </>
  );
}
