import type { ReactNode } from 'react';
import {
  SettingsCard,
  SettingsEmpty,
  SettingsGroupTitle,
  SettingsPageTitle,
} from '../primitives';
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

/** A Settings page: title, description, then each group's card of rows. */
export function SettingsPagePresenter({
  title,
  description,
  groups,
  empty,
}: {
  title: string;
  description?: string;
  groups: SettingsPageGroup[];
  /** Shown instead of groups when there are none (no search results). */
  empty?: { title: string; note: string };
}) {
  return (
    <>
      <SettingsPageTitle title={title} description={description} />
      {groups.map((group) => (
        <section key={group.key} className={styles.group}>
          {group.title && (
            <SettingsGroupTitle title={group.title} crumb={group.crumb} />
          )}
          {group.bare ? group.rows : <SettingsCard>{group.rows}</SettingsCard>}
        </section>
      ))}
      {groups.length === 0 && empty && (
        <SettingsEmpty title={empty.title} note={empty.note} />
      )}
    </>
  );
}
