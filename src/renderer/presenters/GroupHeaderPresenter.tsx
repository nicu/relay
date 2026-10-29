import type { ReactNode } from 'react';
import { Disclosure, ListRow, Text } from '../primitives';
import styles from './GroupHeaderPresenter.module.css';

interface GroupHeaderPresenterProps {
  title: string;
  /** How many it holds, or how many of them are on (`4 of 5`). */
  count: number | string;
  /** The group's mark: a status dot, an epic swatch or a kind's icon. */
  lead?: ReactNode;
  /** At the row's end: a switch where the whole group turns on and off (MCP tools). */
  trail?: ReactNode;
  /** Set where the list folds groups: shows the ⌄ / › disclosure. */
  expanded?: boolean;
  focused: boolean;
}

/** A group's header row in a list: ⌄ ● Title  count, and its trail on the right. */
export function GroupHeaderPresenter({
  title,
  count,
  lead,
  trail,
  expanded,
  focused,
}: GroupHeaderPresenterProps) {
  return (
    <ListRow tone="group" focused={focused}>
      {expanded !== undefined && <Disclosure expanded={expanded} />}
      {lead}
      <Text variant="groupTitle" truncate>
        {title}
      </Text>
      <Text variant="count">{count}</Text>
      {trail && <span className={styles.trail}>{trail}</span>}
    </ListRow>
  );
}
