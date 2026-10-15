import type { ComponentProps, ReactNode } from 'react';
import { ListRow } from './ListRow';
import styles from './EntryRow.module.css';

/**
 * A two-line entry (Needs me, Snoozed): a `ListRow` `entry` with its mark
 * centred on the first line, a title line, a detail line, and a trailing
 * column (the age, a button).
 */
export function EntryRow({
  icon,
  title,
  detail,
  end,
  ...row
}: Omit<ComponentProps<typeof ListRow>, 'tone' | 'children'> & {
  icon: ReactNode;
  title: ReactNode;
  detail: ReactNode;
  end: ReactNode;
}) {
  return (
    <ListRow tone="entry" {...row}>
      <span className={styles.icon}>{icon}</span>
      <span className={styles.body}>
        <span className={styles.line}>{title}</span>
        <span className={styles.line}>{detail}</span>
      </span>
      <span className={styles.end}>{end}</span>
    </ListRow>
  );
}
