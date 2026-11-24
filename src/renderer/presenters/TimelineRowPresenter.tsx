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
  TimelineMark,
  TimelinePace,
  TimelineTrack,
  TreeFold,
  IssueTypeSlot,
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
      <ListRow testId="timeline-header-row" tone="head">
        <span data-testid="timeline-header-issue" className={styles.label}>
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
 * for a bar. On My work's and Standup's Timeline a `note` ends the label
 * (how long it has been the user's) and a `mark` says when it went into
 * progress. On a Roadmap an epic's row folds its issues (`fold`), drawn
 * under it a step in (`nest`).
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
  note,
  mark,
  loading,
  fold,
  nest,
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
  /** A short word at the label's end (`2w`), and what hovering it says. */
  note?: { text: string; title?: string };
  /** A moment on the track (went into progress), and what hovering it says. */
  mark?: { at: number; title?: string };
  /** Its own data is still coming. */
  loading?: boolean;
  /** Rows under it (an epic's issues): its chevron, which folds them. */
  fold?: { expanded: boolean; onToggle: () => void };
  /**
   * How it sits under the row above, on a Roadmap: `leaf` an empty chevron
   * slot, so its glyph lines up with the epics'; `child` (an epic's issue)
   * the epic's chevron and glyph left empty, so its glyph lines up under the
   * epic's key.
   */
  nest?: 'leaf' | 'child';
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
        {nest === 'leaf' && <TreeFold />}
        {nest === 'child' && (
          <span className={styles.nest}>
            <TreeFold />
            <IssueTypeSlot />
          </span>
        )}
        {fold && (
          <TreeFold testId="timeline-row-fold" fold={fold} label="issues" />
        )}
        <IssueKeyPresenter issueKey={issueKey} keyLink={keyLink} type={type} />
        <Text testId="timeline-row-title" variant="rowTitle" truncate>
          {title}
        </Text>
        {(lead || progress || note) && (
          <span className={styles.trail}>
            {note && (
              <span data-testid="timeline-row-note" title={note.title}>
                <Text variant="age">{note.text}</Text>
              </span>
            )}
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
        {mark && (
          <TimelineMark
            testId="timeline-row-mark"
            at={mark.at}
            title={mark.title}
          />
        )}
        {pace && <TimelinePace testId="timeline-row-pace" {...pace} />}
      </TimelineTrack>
    </ListRow>
  );
}
