import type { ReactNode } from 'react';
import { SettingsCard, SettingsGroupTitle, Text } from '../primitives';
import styles from './ShortcutGroupPresenter.module.css';

/** A titled group of shortcut rows, with an optional note under the title. */
export function ShortcutGroupPresenter({
  title,
  note,
  children,
}: {
  title: string;
  note?: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.group}>
      <div className={styles.heading}>
        <SettingsGroupTitle title={title} />
        {note && <Text variant="meta">{note}</Text>}
      </div>
      <SettingsCard>{children}</SettingsCard>
    </section>
  );
}
