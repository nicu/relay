import type { EpicTone } from '../../shared/workflow';
import { Swatch, Text, WorklogBlock } from '../primitives';
import styles from './WorklogBlockPresenter.module.css';

interface WorklogBlockPresenterProps {
  issueKey: string;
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
  title,
  duration,
  epicTone,
  compact,
  selected,
  focused,
}: WorklogBlockPresenterProps) {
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
