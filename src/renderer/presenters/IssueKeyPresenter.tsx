import { shownKey } from '../../shared/new-issue';
import type { StatusKind } from '../../shared/workflow';
import {
  IssueLink,
  IssueTypeIcon,
  StatusIcon,
  Text,
  type IssueLinkActions,
} from '../primitives';
import type { IssueTypeView } from '../view/issueShape';
import styles from './IssueKeyPresenter.module.css';

/** What a key in text knows of its issue, when Relay holds it. */
export interface IssueRefView {
  status?: StatusKind;
  type?: IssueTypeView;
}

/**
 * A row's issue key in the mono key face, led by its status's and type's
 * icons when given (an answer's keys too, `inText` in the sentence's own
 * face): a quiet link out of the tab order when `keyLink` is given (the row
 * has its own menu), plain text otherwise.
 */
export function IssueKeyPresenter({
  issueKey,
  keyLink,
  type,
  status,
  inText = false,
}: {
  issueKey: string;
  /** In running text: the text's font and size, not the mono key face. */
  inText?: boolean;
  keyLink?: IssueLinkActions & { href: string };
  type?: IssueTypeView;
  status?: StatusKind;
}) {
  const key = (
    <Text variant={inText ? 'issueKeyInText' : 'issueKey'}>
      {keyLink ? (
        <IssueLink
          issueKey={issueKey}
          focusable={false}
          face={inText ? 'text' : 'key'}
          {...keyLink}
        />
      ) : (
        shownKey(issueKey)
      )}
    </Text>
  );
  if (!type && !status) return key;
  return (
    <span className={inText ? `${styles.key} ${styles.inText}` : styles.key}>
      {status && <StatusIcon kind={status} />}
      {type && <IssueTypeIcon kind={type.kind} label={type.name} />}
      {key}
    </span>
  );
}
