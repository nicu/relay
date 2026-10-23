import type { EpicTone } from '../../shared/workflow';
import {
  IssueTypeIcon,
  Swatch,
  SyncMark,
  Text,
  WorklogBlock,
  type SyncMarkView,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import styles from './WorklogBlockPresenter.module.css';

interface WorklogBlockPresenterProps {
  issueKey: string;
  /** The issue's type, drawn as an icon before the key. */
  type?: IssueTypeView;
  title: string;
  duration: string;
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
}

/**
 * A worklog (or a timesheet draft) on the calendar: its key, issue title
 * and duration; a narrow one keeps the key.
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
}: WorklogBlockPresenterProps) {
  const syncMark = mark && <SyncMark {...mark} size="xs" />;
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
      tone={epicTone}
      compact={compact}
      top={top}
      selected={selected}
      focused={focused}
      draft={draft}
    >
      {compact ? (
        <span className={styles.line}>
          {swatch}
          {typeIcon}
          <span className={styles.key}>
            <Text variant="blockKey" truncate>
              {issueKey}
            </Text>
          </span>
          <span className={`${styles.title} ${styles.dropTitle}`}>
            <Text variant="blockTitle" truncate>
              {title}
            </Text>
          </span>
          <span className={styles.end}>
            {syncMark}
            <Text variant="blockMeta">{duration}</Text>
          </span>
        </span>
      ) : (
        <>
          <span className={styles.line}>
            {swatch}
            {typeIcon}
            <span className={styles.key}>
              <Text variant="blockKey" truncate>
                {issueKey}
              </Text>
            </span>
            {syncMark}
          </span>
          <span className={styles.clamped}>
            <Text variant="blockTitle">{title}</Text>
          </span>
          <Text variant="blockMeta">{duration}</Text>
        </>
      )}
    </WorklogBlock>
  );
}
