import { Label, StatusIcon, Text, Tile } from '../primitives';
import type { IssueSummaryProps } from './IssueRowPresenter';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './IssueCardPresenter.module.css';

/** One issue as a board card: status and key, title, then epic and age. */
export function IssueCardPresenter({
  issueKey,
  title,
  status,
  parentKey,
  epic,
  age,
  selected,
  focused,
  keyLink,
  type,
}: IssueSummaryProps) {
  return (
    <Tile selected={selected} focused={focused}>
      <span className={styles.top}>
        <StatusIcon kind={status} />
        <IssueKeyPresenter issueKey={issueKey} keyLink={keyLink} type={type} />
        {parentKey && <Text variant="count">› {parentKey}</Text>}
      </span>
      <Text variant="cardTitle">{title}</Text>
      {(epic || age) && (
        <span className={styles.bottom}>
          {epic && <Label tone={epic.tone}>{epic.name}</Label>}
          {age && (
            <span className={styles.age}>
              <Text variant="age">{age}</Text>
            </span>
          )}
        </span>
      )}
    </Tile>
  );
}
