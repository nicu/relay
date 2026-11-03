import type { ReactNode } from 'react';
import { Disclosure, ListRow, Text } from '../primitives';
import styles from './GroupHeaderPresenter.module.css';

const IDS = {
  list: {
    row: 'group-header',
    title: 'group-header-title',
    count: 'group-header-count',
  },
  column: {
    row: 'board-column-header',
    title: 'board-column-title',
    count: 'board-column-count',
  },
};

interface GroupHeaderPresenterProps {
  title: string;
  /** How many it holds, or how many of them are on (`4 of 5`). */
  count: number | string;
  /** The group's mark: a status dot, an epic swatch or a kind's icon. */
  lead?: ReactNode;
  /** A quiet line at the row's end: what the group holds (Unclaimed). */
  detail?: string;
  /** At the row's end: a switch where the whole group turns on and off (MCP tools). */
  trail?: ReactNode;
  /** Set where the list folds groups: shows the ⌄ / › disclosure. */
  expanded?: boolean;
  /** The list's cursor is on it. */
  focused?: boolean;
  /** `column`: heads a board's column, a group of cards. */
  variant?: 'list' | 'column';
}

/** A group's header row: ⌄ ● Title  count, and its trail on the right. */
export function GroupHeaderPresenter({
  title,
  count,
  detail,
  lead,
  trail,
  expanded,
  focused,
  variant = 'list',
}: GroupHeaderPresenterProps) {
  const ids = IDS[variant];
  return (
    <ListRow
      testId={ids.row}
      tone={variant === 'column' ? 'column' : 'group'}
      focused={focused}
    >
      {expanded !== undefined && <Disclosure expanded={expanded} />}
      {lead}
      <Text testId={ids.title} variant="groupTitle" truncate>
        {title}
      </Text>
      <Text testId={ids.count} variant="count">
        {count}
      </Text>
      {detail && (
        <span className={styles.trail}>
          <Text testId="group-header-detail" variant="meta" truncate>
            {detail}
          </Text>
        </span>
      )}
      {trail && <span className={styles.trail}>{trail}</span>}
    </ListRow>
  );
}
