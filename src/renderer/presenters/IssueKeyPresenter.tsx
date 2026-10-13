import { IssueLink, Text, type IssueLinkActions } from '../primitives';

/**
 * A row's issue key in the mono key face: a quiet link out of the tab order
 * when `keyLink` is given (the row has its own menu), plain text otherwise.
 */
export function IssueKeyPresenter({
  issueKey,
  keyLink,
}: {
  issueKey: string;
  keyLink?: IssueLinkActions & { href: string };
}) {
  return (
    <Text variant="issueKey">
      {keyLink ? (
        <IssueLink issueKey={issueKey} focusable={false} {...keyLink} />
      ) : (
        issueKey
      )}
    </Text>
  );
}
