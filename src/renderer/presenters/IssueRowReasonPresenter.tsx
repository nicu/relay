import { ListRow, Text } from '../primitives';
import styles from './IssueRowReasonPresenter.module.css';

/**
 * One reason under an expanded issue row (Overlapping work: a file both
 * changed and how many issues did), lined up with the row's key; cut to fit,
 * whole in its tooltip.
 */
export function IssueRowReasonPresenter({
  issueKey,
  text,
}: {
  issueKey: string;
  text: string;
}) {
  return (
    <ListRow testId={{ id: 'issue-row-reason', 'data-issue-key': issueKey }}>
      <span className={styles.indent} />
      <span className={styles.text} title={text}>
        <Text testId="issue-row-reason-text" variant="meta" truncate>
          {text}
        </Text>
      </span>
    </ListRow>
  );
}
