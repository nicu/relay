import type { EpicTone } from '../../shared/workflow';
import { IssueTypeIcon, Swatch, Text, WorklogBlock } from '../primitives';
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
  selected: boolean;
  focused: boolean;
}

/** A worklog on the calendar: key, issue title and duration. */
export function WorklogBlockPresenter({
  issueKey,
  type,
  title,
  duration,
  epicTone,
  compact,
  selected,
  focused,
}: WorklogBlockPresenterProps) {
  const typeIcon = type && (
    <IssueTypeIcon kind={type.kind} label={type.name} size="sm" />
  );
  return (
    <WorklogBlock
      tone={epicTone}
      compact={compact}
      selected={selected}
      focused={focused}
    >
      {compact ? (
        <span className={styles.line}>
          {epicTone && <Swatch tone={epicTone} />}
          {typeIcon}
          <span className={styles.key}>
            <Text variant="blockKey" truncate>
              {issueKey}
            </Text>
          </span>
          <span className={styles.title}>
            <Text variant="blockTitle" truncate>
              {title}
            </Text>
          </span>
          <span className={styles.end}>
            <Text variant="blockMeta">{duration}</Text>
          </span>
        </span>
      ) : (
        <>
          <span className={styles.line}>
            {epicTone && <Swatch tone={epicTone} />}
            {typeIcon}
            <Text variant="blockKey">{issueKey}</Text>
          </span>
          <Text variant="blockTitle" truncate>
            {title}
          </Text>
          <Text variant="blockMeta">{duration}</Text>
        </>
      )}
    </WorklogBlock>
  );
}
