import type { EpicTone } from '../../shared/workflow';
import {
  Icon,
  IssueTypeIcon,
  Swatch,
  SyncMark,
  Text,
  WorklogBlock,
  type SyncMarkView,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import styles from './WorklogBlockPresenter.module.css';

interface WorklogBlockPresenterProps {
  issueKey: string;
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
  title: string;
  /** Logged or drafted time; none on an issue calendar's chip. */
  duration?: string;
  epicTone?: EpicTone;
  /** One line for short blocks. */
  compact: boolean;
  /** That line at the top of a taller block (a month chip sized by its time). */
  top?: boolean;
  selected: boolean;
  focused: boolean;
  /** Not in Jira yet, or refused. */
  mark?: SyncMarkView;
  /** A timesheet draft, not logged time. */
  draft?: boolean;
  /** A draft the user set: generating again and Auto-fit leave it be. */
  pinned?: boolean;
  /**
   * A timer's entry (docs/plans/playbooks.md › Timers): an issue's real
   * time, a clock by its key; accepted as it is, rounded.
   */
  timer?: 'running' | 'stopped';
}

/**
 * An issue on a calendar: a worklog, a timesheet draft or a timer's entry on the Timesheet
 * (its key, issue title and duration), or an issue on its due date on an
 * issue calendar; a narrow one keeps the key.
 */
export function WorklogBlockPresenter({
  issueKey,
  type,
  title,
  duration,
  epicTone,
  compact,
  top,
  selected,
  focused,
  mark,
  draft,
  pinned,
  timer,
}: WorklogBlockPresenterProps) {
  const clock = timer && (
    <span className={styles.pin}>
      <Icon name="clock" size="xs" />
    </span>
  );
  const pin = pinned && (
    <span className={styles.pin}>
      <Icon name="pin" size="xs" />
    </span>
  );
  const syncMark = mark && (
    <SyncMark testId="worklog-block-mark" {...mark} size="xs" />
  );
  // Each in its own box, so a narrow block can drop it.
  const swatch = epicTone && (
    <span className={styles.swatch}>
      <Swatch tone={epicTone} />
    </span>
  );
  const typeIcon = type && (
    <span className={styles.type}>
      <IssueTypeIcon kind={type.kind} label={type.name} />
    </span>
  );
  return (
    <WorklogBlock
      testId={{
        id: 'worklog-block',
        'data-issue-key': issueKey,
        ...(draft ? { 'data-draft': 'true' } : {}),
        ...(pinned ? { 'data-pinned': 'true' } : {}),
        ...(timer ? { 'data-timer': timer } : {}),
      }}
      tone={epicTone}
      compact={compact}
      top={top}
      selected={selected}
      focused={focused}
      draft={draft}
      timer={timer}
    >
      {compact ? (
        <span className={styles.line}>
          {swatch}
          {typeIcon}
          <span className={styles.key}>
            <Text testId="worklog-block-key" variant="blockKey" truncate>
              {issueKey}
            </Text>
          </span>
          <span className={`${styles.title} ${styles.dropTitle}`}>
            <Text testId="worklog-block-title" variant="blockTitle" truncate>
              {title}
            </Text>
          </span>
          <span className={styles.end}>
            {clock}
            {pin}
            {syncMark}
            {duration !== undefined && (
              <Text testId="worklog-block-duration" variant="blockMeta">
                {duration}
              </Text>
            )}
          </span>
        </span>
      ) : (
        <>
          <span className={styles.line}>
            {swatch}
            {typeIcon}
            <span className={styles.key}>
              <Text testId="worklog-block-key" variant="blockKey" truncate>
                {issueKey}
              </Text>
            </span>
            {clock}
            {pin}
            {syncMark}
          </span>
          <span className={styles.clamped}>
            <Text testId="worklog-block-title" variant="blockTitle">
              {title}
            </Text>
          </span>
          {duration !== undefined && (
            <Text testId="worklog-block-duration" variant="blockMeta">
              {duration}
            </Text>
          )}
        </>
      )}
    </WorklogBlock>
  );
}
