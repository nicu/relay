import type { ComponentProps } from 'react';
import type { Face } from '../../shared/data/models';
import type { GroupTone } from '../../shared/workflow';
import {
  Avatar,
  ListRow,
  ProportionBar,
  Skeleton,
  Text,
  TimelineBar,
  TimelinePace,
  TimelineTrack,
  type IssueLinkActions,
  type ProportionSegment,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './TimelineRowPresenter.module.css';

/** The Gantt's column titles: `Issue` (or `Epic`), then each week's first day. */
export function TimelineHeadPresenter({
  weeks,
  label = 'Issue',
}: {
  /** A label per week; none leaves its column blank. */
  weeks: readonly (string | undefined)[];
  /** Over the label column. */
  label?: string;
}) {
  return (
    <div className={styles.head}>
      <ListRow testId="timeline-head-row" tone="head">
        <span data-testid="timeline-head-issue" className={styles.label}>
          {label}
        </span>
        <TimelineTrack weeks={weeks.length} labels={weeks} />
      </ListRow>
    </div>
  );
}

/**
 * One issue on the Gantt: its key and title, then its bar across the weeks.
 * An epic on the Roadmap adds its lead's face, its progress and `done/total`
 * to the label, and its pace to the track; one still syncing has a skeleton
 * for a bar.
 */
export function TimelineRowPresenter({
  issueKey,
  type,
  title,
  keyLink,
  weeks,
  today,
  bar,
  lead,
  progress,
  pace,
  loading,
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
  bar?: { from: number; to: number; tone: GroupTone } & Pick<
    ComponentProps<typeof TimelineBar>,
    'done' | 'outline' | 'hatched' | 'title'
  >;
  /** Whose it is (an epic's lead). */
  lead?: Face;
  /** Its issues by status, and `6/14`. */
  progress?: { segments: ProportionSegment[]; label: string; count: string };
  pace?: ComponentProps<typeof TimelinePace>;
  /** Its own data is still coming. */
  loading?: boolean;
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
        {(lead || progress) && (
          <span className={styles.trail}>
            {lead && (
              <Avatar
                testId="timeline-row-lead"
                name={lead.name}
                src={lead.avatarUrl}
                size="xs"
              />
            )}
            {progress && (
              <>
                <span className={styles.progress}>
                  <ProportionBar
                    testId="timeline-row-progress"
                    segments={progress.segments}
                    label={progress.label}
                  />
                </span>
                <Text testId="timeline-row-count" variant="count">
                  {progress.count}
                </Text>
              </>
            )}
          </span>
        )}
      </span>
      <TimelineTrack weeks={weeks} today={today}>
        {loading ? (
          <span className={styles.skeleton}>
            <Skeleton width={1} />
          </span>
        ) : (
          bar && (
            <TimelineBar testId="timeline-row-bar" {...bar} label={issueKey} />
          )
        )}
        {pace && <TimelinePace testId="timeline-row-pace" {...pace} />}
      </TimelineTrack>
    </ListRow>
  );
}
