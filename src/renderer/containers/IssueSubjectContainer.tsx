import { useIssueDetails } from '../data/useIssueDetails';
import { IssueKeyPresenter } from '../presenters/IssueKeyPresenter';
import { issueTypeView } from '../view-models/issueRow';

/**
 * The issue a dialog is about, in its header (`Dialog`'s `subject`): its key
 * led by its type's icon, as rows and headers draw it (`IssueKeyPresenter`);
 * the key alone while the issue loads or for one the app doesn't hold.
 */
export function IssueSubjectContainer({ issueKey }: { issueKey: string }) {
  const issue = useIssueDetails(issueKey).data?.issue;
  return (
    <IssueKeyPresenter
      testId="dialog-subject-key"
      issueKey={issueKey}
      type={issue ? issueTypeView(issue.type) : undefined}
    />
  );
}
