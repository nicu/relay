import { RailSection } from '../primitives';
import type { ContextIssueView } from '../view-models/assistantContext';
import { IssueLabelsPresenter } from './IssueLabelsPresenter';
import { IssueTitlePresenter } from './IssueTitlePresenter';
import styles from './ContextIssueCardPresenter.module.css';

/**
 * An issue chat's issue (its key is the toolbar's): its title and its chips
 * (status, assignee, fix versions), the issue panel's own.
 */
export function ContextIssueCardPresenter({
  issue,
}: {
  issue: ContextIssueView;
}) {
  return (
    <RailSection testId="assistant-context-issue" label="Issue">
      <div className={styles.card}>
        <IssueTitlePresenter text={issue.summary} />
        <IssueLabelsPresenter view={issue.labels} />
      </div>
    </RailSection>
  );
}
