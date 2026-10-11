import { IssueLink, Text, type IssueLinkActions } from '../primitives';
import styles from './RuleEditor.module.css';

export interface RuleHitView {
  id: string;
  /** Issue key, or a day for day rules. */
  subject: string;
  isIssue: boolean;
  title: string;
  age: string;
}

/** Last 30 days of matches: key, title, age. */
export function RuleHitsPresenter({
  hits,
  linkFor,
}: {
  hits: RuleHitView[];
  linkFor: (key: string) => IssueLinkActions & { href: string };
}) {
  if (hits.length === 0) {
    return <Text variant="detailMuted">No matches yet.</Text>;
  }
  return (
    <>
      {hits.map((hit) => (
        <span key={hit.id} className={styles.hit}>
          <Text variant="issueKey">
            {hit.isIssue ? (
              <IssueLink issueKey={hit.subject} {...linkFor(hit.subject)} />
            ) : (
              hit.subject
            )}
          </Text>
          <span className={styles.hitTitle}>
            <Text variant="detail" truncate>
              {hit.title}
            </Text>
          </span>
          <Text variant="age">{hit.age}</Text>
        </span>
      ))}
    </>
  );
}
