import { issueUnavailable } from '../view-models/issuePanel';
import { MessagePresenter } from './MessagePresenter';

/**
 * In place of a page whose data isn't here and isn't coming now: Jira's
 * reason when a fetch failed, else that it loads once Jira is reachable.
 */
export function IssueUnavailablePresenter({
  issueKey,
  error,
}: {
  issueKey: string;
  error?: string;
}) {
  return <MessagePresenter {...issueUnavailable(issueKey, error)} />;
}
