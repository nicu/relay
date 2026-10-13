import { Icon } from './Icon';
import styles from './RowTag.module.css';

/** An issue's story points as a small outlined box (`3`), in rows and cards. */
export function PointsTag({ points }: { points: string }) {
  return (
    <span className={styles.points} title={`${points} points`}>
      {points}
    </span>
  );
}

/** An issue's pull request (`⑂ #1493`), quiet, in rows. */
export function PullRequestTag({ label }: { label: string }) {
  return (
    <span className={styles.pr} title={`Pull request ${label}`}>
      <Icon name="pull-request" size="sm" />
      {label}
    </span>
  );
}

/** A bug among other issues: `Bug` on a tint of the bug colour. */
export function BugTag() {
  return <span className={styles.bug}>Bug</span>;
}
