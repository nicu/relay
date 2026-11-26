import { ChangeRow, Text } from '../primitives';
import { IssueKeyPresenter } from './IssueKeyPresenter';
import styles from './RuleAskPresenter.module.css';

/**
 * A rule's Jira action waiting for review: the issue and what changes, as
 * a change set's row reads, then why approving failed.
 */
export function RuleAskPresenter({
  issueKey,
  text,
  detail,
  error,
}: {
  issueKey: string;
  /** "Move to Ready to test", "Comment “Passed dev testing”". */
  text: string;
  /** The issue's summary. */
  detail?: string;
  error?: string;
}) {
  return (
    <div data-testid="rule-ask" className={styles.ask}>
      <ChangeRow
        testId="rule-ask-row"
        mark={null}
        subject={
          <IssueKeyPresenter testId="rule-ask-key" issueKey={issueKey} />
        }
        issueKey={issueKey}
        text={text}
        time="Jira"
        detail={detail}
        actions={[]}
      />
      {error && (
        <span role="alert">
          <Text testId="rule-ask-error" variant="error">
            {error}
          </Text>
        </span>
      )}
    </div>
  );
}
