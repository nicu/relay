import { useState } from 'react';
import {
  decidedOn,
  decisionDay,
  decisionSourceText,
  type Decision,
  type DecisionDraft,
} from '../../shared/decisions';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { bindingLabel } from '../../shared/keymap';
import { DecisionDialogPresenter } from '../presenters/DecisionDialogPresenter';

/**
 * What the decision dialog shows: a decision to record (`decisions.record`,
 * prefilled) or one recorded, to edit (`decisions.openEditor`).
 */
export type DecisionRequest =
  | { mode: 'add'; draft: DecisionDraft }
  | { mode: 'edit'; decision: Decision };

/**
 * The decision dialog (docs/plans/decision-record.md): the user edits the
 * words (and the day) before saving, which runs `decisions.add` or
 * `decisions.edit`, an undo step; a refusal stays in the dialog.
 */
export function DecisionDialogContainer({
  request,
  onClose,
}: {
  request: DecisionRequest;
  onClose: () => void;
}) {
  const start = request.mode === 'add' ? request.draft : request.decision;
  const { platform } = usePlatform();
  const [text, setText] = useState(start.text);
  const [day, setDay] = useState(() => decisionDay(start.decidedAt));
  const [error, setError] = useState<string | undefined>();

  const save = () => {
    const decidedAt = decidedOn(day, start.decidedAt);
    const run =
      request.mode === 'add'
        ? runCommand('decisions.add', { ...request.draft, text, decidedAt })
        : runCommand('decisions.edit', {
            id: request.decision.id,
            text,
            ...(decidedAt !== start.decidedAt ? { decidedAt } : {}),
          });
    void run.then(onClose, (failed: unknown) =>
      setError(failed instanceof Error ? failed.message : String(failed)),
    );
  };

  const where = decisionSourceText(start.source);
  const about = [
    ...(start.decidedBy ? [`Decided by ${start.decidedBy.name}`] : []),
    ...(where ? [where] : []),
    'kept in Relay, not Jira',
  ].join(' · ');

  return (
    <DecisionDialogPresenter
      title={`${request.mode === 'add' ? 'Record decision' : 'Edit decision'} on ${start.epicKey}`}
      text={text}
      day={day}
      about={about}
      error={error}
      saveLabel={request.mode === 'add' ? 'Record' : 'Save'}
      saveShortcut={bindingLabel('Mod+Enter', platform)}
      onText={setText}
      onDay={setDay}
      onSave={save}
      onCancel={onClose}
    />
  );
}
