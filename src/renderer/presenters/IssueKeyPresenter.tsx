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
 * icons when given (an answer's keys too): a quiet link out of the tab
 * order when `keyLink` is given (the row has its own menu), plain text
 * otherwise.
 */
export function IssueKeyPresenter({
  issueKey,
  keyLink,
  type,
  status,
}: {
  issueKey: string;
  keyLink?: IssueLinkActions & { href: string };
  type?: IssueTypeView;
  status?: StatusKind;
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
  if (!type && !status) return key;
  return (
    <span className={styles.key}>
      {status && <StatusIcon kind={status} />}
      {type && <IssueTypeIcon kind={type.kind} label={type.name} />}
      {key}
    </span>
  );
}
