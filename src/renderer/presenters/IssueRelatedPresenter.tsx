import type { ReactNode } from 'react';
import { GhostButton, RailHint, RailSection, Text } from '../primitives';
import styles from './IssueRelatedPresenter.module.css';

/**
 * Related: the parent, subtasks and linked issues, grouped by how they
 * relate, as a (virtual) list of `GroupHeaderPresenter` `rail`s and
 * `RelatedRowPresenter`s. `onAdd` links another issue (+). The rail's is a
 * section, shown empty with a hint; the issue panel's sits under the
 * description, shown only with issues.
 */
export function IssueRelatedPresenter({
  count,
  list,
  onAdd,
  panel,
}: {
  count: number;
  list: ReactNode;
  onAdd?: () => void;
  panel?: boolean;
}) {
  if (panel) {
    if (count === 0) return null;
    return (
      <section data-testid="issue-related" className={styles.related}>
        <span className={styles.relatedHeading}>
          <Text testId="issue-related-title" variant="heading">
            Linked work
          </Text>
          <Text testId="issue-related-count" variant="count">
            {count}
          </Text>
          {onAdd && (
            <span className={styles.relatedAdd}>
              <GhostButton
                icon="plus"
                testId="issue-related-link-to-issue"
                label="Link to issue"
                iconOnly
                onClick={onAdd}
              />
            </span>
          )}
        </span>
        {list}
      </section>
    );
  }
  if (count === 0 && !onAdd) return null;
  return (
    <RailSection
      testId="issue-related"
      title="Linked work"
      count={count}
      actions={
        onAdd ? [{ label: 'Link to issue', icon: 'plus', onClick: onAdd }] : []
      }
    >
      {list}
      {count === 0 && (
        <RailHint testId="issue-related-hint">
          <Text variant="meta">
            Link what blocks this issue, what it blocks, and what it relates to.
          </Text>
        </RailHint>
      )}
    </RailSection>
  );
}
