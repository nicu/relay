import {
  Card,
  Pressable,
  ProportionBar,
  Text,
  type ProportionSegment,
} from '../primitives';
import type { TestId } from '../primitives/testId';
import styles from './BugBarsPresenter.module.css';

/** One counted thing: a file, a component. */
export interface BugBar {
  id: string;
  label: string;
  /** Drawn in mono (a path). */
  mono?: boolean;
  /** Its share of the busiest row, split by what it counts. */
  segments: ProportionSegment[];
  /** `9`, or `14 · 4 reopened`. */
  count: string;
  /** Read out instead of the bar: `9 bugs, 12 commits`. */
  detail: string;
  /** A click opens what it counts (a file's bugs and commits). */
  onOpen?: () => void;
}

/**
 * A card of counts as bars (the Bugs view's Where bug fixes land, By
 * component): its title and what it counts, a row per thing, its bar
 * against the busiest; a line when there's nothing.
 */
export function BugBarsPresenter({
  testId,
  title,
  detail,
  rows,
  empty,
}: {
  testId: TestId;
  title: string;
  /** What it counts: `files changed by commits naming a Bug, last 90 days`. */
  detail: string;
  rows: BugBar[];
  empty: string;
}) {
  return (
    <Card testId={testId}>
      <div className={styles.head}>
        <Text variant="heading" as="h2">
          {title}
        </Text>
        <Text variant="meta">{detail}</Text>
      </div>
      {rows.length === 0 ? (
        <Text testId="bug-bars-empty" variant="meta">
          {empty}
        </Text>
      ) : (
        <ul className={styles.rows}>
          {rows.map((row) => {
            const content = (
              <>
                <Text variant={row.mono ? 'mono' : 'body'} truncate>
                  {row.label}
                </Text>
                <ProportionBar segments={row.segments} label={row.detail} />
                <Text variant="count">{row.count}</Text>
              </>
            );
            return (
              <li
                key={row.id}
                data-testid="bug-bar"
                data-bug-bar={row.id}
                title={row.detail}
              >
                {row.onOpen ? (
                  <Pressable
                    testId="bug-bar-open"
                    className={styles.row}
                    onClick={row.onOpen}
                  >
                    {content}
                  </Pressable>
                ) : (
                  <div className={styles.row}>{content}</div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
