import { IssueKeyPresenter } from '../presenters/IssueKeyPresenter';
import { personLead } from '../view-models/menuLeads';
import { IssueSubjectContainer } from './IssueSubjectContainer';
import { useState } from 'react';
import { decidedOn, decisionDay } from '../../shared/decisions';
import { runCommand } from '../hooks/useCommands';
import { usePlatform } from '../hooks/usePlatform';
import { bindingLabel } from '../../shared/keymap';
import { DecisionDialogPresenter } from '../presenters/DecisionDialogPresenter';
import type { DecisionRequest } from '../view-models/dialogRequests';
import { errorMessage } from '../../shared/errors';

/**
 * The decision dialog (docs/plans/decision-record.md): the user edits the
 * words (and the day) before saving, which runs `decisions.add` or
 * `decisions.change`, an undo step; a refusal stays in the dialog.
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
        : runCommand('decisions.change', {
            id: request.decision.id,
            text,
            ...(decidedAt !== start.decidedAt ? { decidedAt } : {}),
          });
    void run.then(onClose, (failed: unknown) => setError(errorMessage(failed)));
  };

  // Who decided, with their face, and where, its key as keys are drawn.
  const { decidedBy, source } = start;
  const about = (
    <>
      {decidedBy && (
        <>
          {personLead(decidedBy, { size: 'xs' })} Decided by {decidedBy.name}{' '}
          ·{' '}
        </>
      )}
      {source && (
        <>
          {source.kind === 'comment' ? 'Comment on ' : ''}
          <IssueKeyPresenter
            testId="decision-about-key"
            issueKey={source.issueKey}
            inText
          />{' '}
          ·{' '}
        </>
      )}
      kept in Relay, not Jira
    </>
  );

  return (
    <DecisionDialogPresenter
      title={request.mode === 'add' ? 'Record decision' : 'Edit decision'}
      subject={<IssueSubjectContainer issueKey={start.epicKey} />}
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
