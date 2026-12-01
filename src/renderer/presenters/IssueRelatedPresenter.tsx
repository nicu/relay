import type { ReactNode } from 'react';
import { RailHint, RailSection, Text } from '../primitives';

/**
 * Related: the parent, subtasks and linked issues, grouped by how they
 * relate, as a (virtual) list of `GroupHeaderPresenter` `rail`s and
 * `RelatedRowPresenter`s. `onAdd` links another issue (+). A rail section,
 * shown empty with a hint, in the page's rail and the issue panel alike.
 */
export function IssueRelatedPresenter({
  count,
  list,
  onAdd,
}: {
  count: number;
  list: ReactNode;
  onAdd?: () => void;
}) {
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
