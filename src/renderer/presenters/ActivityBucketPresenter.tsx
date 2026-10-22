import { IssueLink, Swatch, Text, type IssueLinkActions } from '../primitives';
import type { SourceTone } from '../../shared/activity';
import styles from './ActivityBucketPresenter.module.css';

export interface ActivityBucketGroup {
  /** The issue's key; null for commits that name none. */
  key: string | null;
  summary: string;
  items: {
    id: string;
    time: string;
    lane: string;
    tone: SourceTone;
    label: string;
  }[];
}

interface ActivityBucketPresenterProps {
  heading: string;
  /** `12 events · 3 commits`. */
  count: string;
  groups: ActivityBucketGroup[];
  linkFor: (key: string) => IssueLinkActions & { href: string };
}

/**
 * What a picked dot holds (or the whole range), by issue: each signal's
 * time, source and what it was.
 */
export function ActivityBucketPresenter({
  heading,
  count,
  groups,
  linkFor,
}: ActivityBucketPresenterProps) {
  return (
    <section className={styles.bucket} aria-label={heading}>
      <Text variant="heading" as="h2">
        {heading}
      </Text>
      <Text variant="meta">{count}</Text>
      {groups.length === 0 ? (
        <Text variant="meta">Nothing here.</Text>
      ) : (
        <ul className={styles.groups}>
          {groups.map((group) => (
            <li key={group.key ?? ''} className={styles.group}>
              <span className={styles.issue}>
                <Text variant="issueKey">
                  {group.key ? (
                    <IssueLink
                      issueKey={group.key}
                      focusable={false}
                      {...linkFor(group.key)}
                    />
                  ) : (
                    'No issue'
                  )}
                </Text>
                <Text variant="detail" truncate>
                  {group.summary}
                </Text>
              </span>
              <ul className={styles.items}>
                {group.items.map((item) => (
                  <li key={item.id} className={styles.item}>
                    <Text variant="age">{item.time}</Text>
                    <Swatch tone={item.tone} />
                    <Text variant="detailMuted" truncate>
                      {item.label}
                    </Text>
                    <Text variant="detailFaint">{item.lane}</Text>
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
