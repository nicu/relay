import { useState } from 'react';
import { PREVIEW_DAYS } from '../../shared/rules/check';
import { saveImpactText } from '../../shared/rules/text';
import { useMutation } from '../data/useMutation';
import { useSaveImpact } from '../data/useSaveImpact';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';
import { SaveImpactListContainer } from './SaveImpactListContainer';

/**
 * Re-check Inbox (`rules.resort`, docs/rules.md › Saving: stored changes):
 * the stored-changes question for every rule at once, with its counts;
 * Apply re-decides them (undoable). Nothing to move: a short note.
 */
export function RecheckInboxContainer({ onClose }: { onClose: () => void }) {
  const impact = useSaveImpact(undefined).data;
  // The issues unticked: left as they are.
  const [skip, setSkip] = useState<string[]>([]);
  const resort = useMutation('rulesResort');
  const title = 'Re-check Inbox';
  if (impact === undefined) {
    return (
      <ConfirmPresenter
        title={title}
        detail={`Checking the changes of the last ${PREVIEW_DAYS} days…`}
        onCancel={onClose}
      />
    );
  }
  if (impact === null) {
    return (
      <ConfirmPresenter
        title={title}
        detail="Nothing to move: Inbox already matches your rules."
        cancelLabel="OK"
        onCancel={onClose}
      />
    );
  }
  // The issues as rails draw them, each ticked to move or not.
  const all = impact.comesInKeys.length + impact.leavesKeys.length;
  const moving = all - skip.length;
  return (
    <ConfirmPresenter
      title={title}
      detail={`${saveImpactText(impact)}. Untick what should stay as it is.`}
      confirmLabel={moving === all ? 'Apply' : `Apply ${moving} of ${all}`}
      canConfirm={moving > 0}
      onConfirm={() => {
        void resort.run(skip.length > 0 ? { skip } : {});
        onClose();
      }}
      onCancel={onClose}
    >
      <SaveImpactListContainer impact={impact} skip={skip} onSkip={setSkip} />
    </ConfirmPresenter>
  );
}
