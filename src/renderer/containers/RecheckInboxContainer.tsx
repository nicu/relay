import { PREVIEW_DAYS } from '../../shared/rules/check';
import { saveImpactKeys, saveImpactText } from '../../shared/rules/text';
import { useMutation } from '../data/useMutation';
import { useSaveImpact } from '../data/useSaveImpact';
import { ConfirmPresenter } from '../presenters/ConfirmPresenter';

/**
 * Re-check Inbox (`rules.resort`, docs/rules.md › Saving: stored changes):
 * the stored-changes question for every rule at once, with its counts;
 * Apply re-decides them (undoable). Nothing to move: a short note.
 */
export function RecheckInboxContainer({ onClose }: { onClose: () => void }) {
  const impact = useSaveImpact(undefined).data;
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
  // The keys inline: a dialog has room for them.
  const keys = saveImpactKeys(impact).split('\n').join('. ');
  return (
    <ConfirmPresenter
      title={title}
      detail={`${saveImpactText(impact)}. ${keys}.`}
      confirmLabel="Apply"
      onConfirm={() => {
        void resort.run({});
        onClose();
      }}
      onCancel={onClose}
    />
  );
}
