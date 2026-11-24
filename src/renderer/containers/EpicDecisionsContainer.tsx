import { useEpicDecisions } from '../hooks/useEpicDecisions';
import { DecisionRowPresenter } from '../presenters/DecisionRowPresenter';
import { IssueDecisionsPresenter } from '../presenters/IssueDecisionsPresenter';
import type { DecisionRowView } from '../view-models/decisions';
import { RailListContainer } from './RailListContainer';

/**
 * An epic's Decisions, in its rail (docs/plans/decision-record.md): its
 * decision record, newest first; a click or ↵ opens where one was
 * decided, its menu (right-click, ⇧F10) edits or removes it, + records one.
 */
export function EpicDecisionsContainer({ epicKey }: { epicKey: string }) {
  const decisions = useEpicDecisions(epicKey);
  return (
    <IssueDecisionsPresenter
      count={decisions.rows.length}
      onAdd={decisions.add}
      list={
        <RailListContainer<DecisionRowView>
          items={decisions.rows}
          getKey={(row) => row.id}
          getLabel={(row) => row.text}
          label="Decisions"
          renderItem={(row, state) => (
            <DecisionRowPresenter decision={row} focused={state.focused} />
          )}
          onOpen={decisions.open}
          onMenu={decisions.menu}
        />
      }
    />
  );
}
