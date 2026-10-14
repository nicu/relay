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
  return error ? (
    <MessagePresenter
      title={`Couldn’t load ${issueKey}`}
      detail={error}
      tone="error"
    />
  ) : (
    <MessagePresenter
      title={`${issueKey} isn’t here yet`}
      detail="It loads from Jira once you’re online."
    />
  );
}
