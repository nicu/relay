import type { ReactNode } from 'react';
import { RailHint, RailSection, Text } from '../primitives';

/**
 * Decisions (docs/plans/decision-record.md): an epic's decision record,
 * newest first, as a (virtual) list of `DecisionRowPresenter`s; + records
 * one. With none, a hint on how to record one.
 */
export function IssueDecisionsPresenter({
  count,
  list,
  onAdd,
}: {
  count: number;
  list: ReactNode;
  onAdd: () => void;
}) {
  return (
    <RailSection
      testId="issue-decisions"
      title="Decisions"
      count={count}
      actions={[{ label: 'Record decision', icon: 'plus', onClick: onAdd }]}
    >
      {list}
      {count === 0 && (
        <RailHint testId="issue-decisions-hint">
          <Text variant="meta">
            Why it is like this: right-click a comment (or text selected in one)
            and pick Record as Decision, or + to write one. Kept in Relay, not
            Jira.
          </Text>
        </RailHint>
      )}
    </RailSection>
  );
}
