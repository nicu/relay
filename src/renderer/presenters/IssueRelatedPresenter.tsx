import type { ReactNode } from 'react';
import { RailSection } from '../primitives';

/**
 * Related: the parent, subtasks and linked issues, grouped by how they
 * relate, as a (virtual) list of `GroupHeaderPresenter` `rail`s and
 * `RelatedRowPresenter`s. `onAdd` links another issue (+). A rail section
 * in the page's rail and the issue panel alike, only while it holds
 * something: linking one is ⌘L (⌥L on a list's row), the row menu's and ⌘K's.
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
  if (count === 0) return null;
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
    </RailSection>
  );
}
