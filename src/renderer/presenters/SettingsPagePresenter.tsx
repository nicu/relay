import type { ReactNode } from 'react';
import { Card, SettingsEmpty, SettingsGroupTitle } from '../primitives';
import styles from './SettingsPagePresenter.module.css';

export interface SettingsPageGroup {
  key: string;
  title?: string;
  /** "› group" beside the title, in search results. */
  crumb?: string;
  /** Without a card: the content draws its own (the shortcuts editor). */
  bare?: boolean;
  rows: ReactNode;
}

/** A Settings page's body: each group's card of rows (the title is the layout's header). */
export function SettingsPagePresenter({
  groups,
  empty,
}: {
  groups: SettingsPageGroup[];
  /** Shown instead of groups when there are none (no search results). */
  empty?: { title: string; note: string };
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
      {groups.length === 0 && empty && (
        <SettingsEmpty
          testId="settings-empty"
          title={empty.title}
          note={empty.note}
        />
      )}
    </>
  );
}
