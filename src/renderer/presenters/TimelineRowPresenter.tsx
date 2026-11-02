import type { GroupTone } from '../../shared/workflow';
import {
  ListRow,
  Text,
  TimelineBar,
  TimelineTrack,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './TimelineRowPresenter.module.css';

/** The Gantt's column titles: `Issue`, then each week's first day. */
export function TimelineHeadPresenter({
  weeks,
}: {
  /** A label per week; none leaves its column blank. */
  weeks: readonly (string | undefined)[];
}) {
  return (
    <div className={styles.head}>
      <ListRow testId="timeline-head-row" tone="head">
        <span data-testid="timeline-head-issue" className={styles.label}>
          Issue
        </span>
        <TimelineTrack weeks={weeks.length} labels={weeks} />
      </ListRow>
    </div>
  );
}

/** One issue on the Gantt: its key and title, then its bar across the weeks. */
export function TimelineRowPresenter({
  issueKey,
  type,
  title,
  keyLink,
  weeks,
  today,
  bar,
  selected,
  focused,
}: {
  issueKey: string;
  type?: IssueTypeView;
  title: string;
  keyLink?: IssueLinkActions & { href: string };
  weeks: number;
  /** Along the track, 0–1. */
  today: number;
  bar?: { from: number; to: number; tone: GroupTone };
  selected: boolean;
  focused: boolean;
}) {
  return (
    <ListRow
      testId={{ id: 'timeline-row', 'data-issue-key': issueKey }}
      selected={selected}
      focused={focused}
    >
      <span className={styles.label}>
        <IssueKeyPresenter issueKey={issueKey} keyLink={keyLink} type={type} />
        <Text testId="timeline-row-title" variant="rowTitle" truncate>
          {title}
        </Text>
      </span>
      <TimelineTrack weeks={weeks} today={today}>
        {bar && (
          <TimelineBar testId="timeline-row-bar" {...bar} label={issueKey} />
        )}
      </TimelineTrack>
    </ListRow>
  );
}
