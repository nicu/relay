import type { ReactNode } from 'react';
import { Card, SettingsGroupTitle, Text } from '../primitives';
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
    <section
      data-testid="shortcut-group"
      data-group-title={title}
      className={styles.group}
    >
      <div className={styles.heading}>
        <SettingsGroupTitle testId="shortcut-group-title" title={title} />
        {note && (
          <Text testId="shortcut-group-note" variant="meta">
            {note}
          </Text>
        )}
      </div>
      <Card variant="list">{children}</Card>
    </section>
  );
}
