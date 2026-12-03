import { shownKey } from '../../shared/new-issue';
import type { StatusKind } from '../../shared/workflow';
import {
  IssueLink,
  IssueTypeIcon,
  StatusIcon,
  Text,
  testPart,
  type IssueLinkActions,
  type TestId,
} from '../primitives';
import type { IssueTypeView } from '../view-models/issueRow';
import styles from './IssueKeyPresenter.module.css';

/**
 * A row's issue key in the mono key face, led by its status's and type's
 * icons when given (an answer's keys too, `inText` in the sentence's own
 * face): a quiet link out of the tab order when `keyLink` is given (the row
 * has its own menu), previewing its issue on hover; plain text otherwise.
 * A row's key (not a header's, prose's or text's) is the row's to a plain
 * click, a link only with ⌘/Ctrl (`inRow`: a new tab). In a header
 * (`header`) the key is focusable and doesn't preview: its issue is the
 * one shown. In prose (`inline`) it is the accent's, and focusable.
 */
export function IssueKeyPresenter({
  issueKey,
  keyLink,
  type,
  status,
  inText = false,
  header = false,
  inline = false,
  testId = 'issue-key',
}: {
  issueKey: string;
  /** In running text: the text's font and size, not the mono key face. */
  inText?: boolean;
  /** A header's key: in the tab order, no preview. */
  header?: boolean;
  /** A link in prose (a comment's, a description's): accent, in the tab order. */
  inline?: boolean;
  keyLink?: IssueLinkActions & { href: string };
  type?: IssueTypeView;
  status?: StatusKind;
  /** The thing whose key this is (`issue-row-key`); an issue's own otherwise. */
  testId?: TestId;
}) {
  const key = (
    <Text testId={testId} variant={inText ? 'issueKeyInText' : 'issueKey'}>
      {keyLink ? (
        <IssueLink
          testId={testPart(testId, 'link')}
          issueKey={issueKey}
          label={shownKey(issueKey)}
          focusable={header || inline}
          variant={inline ? 'inline' : 'quiet'}
          face={inText ? 'text' : 'key'}
          previews={!header}
          inRow={!header && !inline && !inText}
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
      {status && (
        <StatusIcon testId={testPart(testId, 'status')} kind={status} />
      )}
      {type && (
        <IssueTypeIcon
          testId={testPart(testId, 'type')}
          kind={type.kind}
          label={type.name}
        />
      )}
      {key}
    </span>
  );
}
