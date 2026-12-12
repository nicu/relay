import type { ReactNode } from 'react';
import {
  Disclosure,
  ListRow,
  Text,
  ToolButton,
  testAttrs,
  testPart,
  type TestId,
} from '../primitives';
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
  /**
   * What the group is opens as a page of its own (a release's group): ↗ at
   * the row's end. Marked `data-row-action`, so pressing it doesn't fold
   * the group.
   */
  open?: { label: string; onOpen: () => void };
  /**
   * On a Gantt (the Releases page's Timeline): the group's own bar across
   * the weeks. Its title and ↗ then keep to the Gantt's label column, and
   * the detail goes in `title`, what hovering the row says.
   */
  track?: ReactNode;
  /** Set where the list folds groups: shows the ⌄ / › disclosure. */
  expanded?: boolean;
  /** The list's cursor is on it. */
  focused?: boolean;
  /**
   * `column`: heads a board's column, a group of cards. `rail`: a group's
   * name among a rail section's rows (Linked work's `Blocked by 2`, a
   * release's notes), small and low in its row, folding nothing.
   */
  variant?: 'list' | 'column' | 'rail';
  /** The rail's row: its own test id (`related-group`, with `data-group`). */
  testId?: TestId;
}

/** A group's header row: ⌄ ● Title  count, and its trail on the right. */
export function GroupHeaderPresenter({
  title,
  count,
  detail,
  lead,
  trail,
  open,
  track,
  expanded,
  focused,
  variant = 'list',
  testId,
}: GroupHeaderPresenterProps) {
  if (variant === 'rail') {
    const target = testId ?? 'rail-group';
    return (
      <div {...testAttrs(target)} className={styles.rail}>
        {lead}
        <Text testId={testPart(target, 'title')} variant="sideHeading">
          {title}
        </Text>
        <Text testId={testPart(target, 'count')} variant="count">
          {count}
        </Text>
      </div>
    );
  }
  const ids = IDS[variant];
  if (track) {
    return (
      <ListRow testId={ids.row} tone="group" focused={focused}>
        <span className={styles.label} title={detail}>
          {expanded !== undefined && <Disclosure expanded={expanded} />}
          {lead}
          <Text testId={ids.title} variant="groupTitle" truncate>
            {title}
          </Text>
          <Text testId={ids.count} variant="count">
            {count}
          </Text>
          {open && (
            <span className={styles.trail} data-row-action="">
              <ToolButton
                testId="group-header-open"
                size="sm"
                icon="arrow-up-right"
                label={open.label}
                onClick={open.onOpen}
              />
            </span>
          )}
        </span>
        {track}
      </ListRow>
    );
  }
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
        <span className={styles.detail}>
          <Text testId="group-header-detail" variant="meta" truncate>
            {detail}
          </Text>
        </span>
      )}
      {trail && <span className={styles.trail}>{trail}</span>}
      {open && (
        <span
          className={detail || trail ? styles.open : styles.trail}
          data-row-action=""
        >
          <ToolButton
            testId="group-header-open"
            size="sm"
            icon="arrow-up-right"
            label={open.label}
            onClick={open.onOpen}
          />
        </span>
      )}
    </ListRow>
  );
}
