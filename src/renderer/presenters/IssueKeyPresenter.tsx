import { shownKey } from '../../shared/new-issue';
import {
  IssueLink,
  IssueTypeIcon,
  Text,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import styles from './IssueKeyPresenter.module.css';

/**
 * A row's issue key in the mono key face, led by its type's icon when `type`
 * is given: a quiet link out of the tab order when `keyLink` is given (the
 * row has its own menu), plain text otherwise.
 */
export function IssueKeyPresenter({
  issueKey,
  keyLink,
  type,
}: {
  issueKey: string;
  keyLink?: IssueLinkActions & { href: string };
  type?: IssueTypeView;
}) {
  const key = (
    <Text variant="issueKey">
      {keyLink ? (
        <IssueLink issueKey={issueKey} focusable={false} {...keyLink} />
      ) : (
        shownKey(issueKey)
      )}
    </Text>
  );
  if (!type) return key;
  return (
    <span className={styles.key}>
      <IssueTypeIcon kind={type.kind} label={type.name} />
      {key}
    </span>
  );
}
