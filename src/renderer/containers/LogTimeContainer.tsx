import { useState } from 'react';
import { isIssueKey } from '../../shared/issue-key';
import {
  initialValues,
  readWorklogForm,
  type LogTimeRequest,
} from '../../shared/worklog-form';
import { useIssueDetails } from '../data/useIssueDetails';
import { useMutation } from '../data/useMutation';
import { LogTimePresenter } from '../presenters/LogTimePresenter';

/**
 * Log Time (`worklog.log`), Edit Worklog (`worklog.edit`) and Edit Draft
 * (`timesheet.editDraft`, which accepts it as changed): one dialog; saving
 * goes to Jira through the outbox, so it works offline and undoes.
 */
export function LogTimeContainer({
  request,
  onClose,
}: {
  request: LogTimeRequest;
  onClose: () => void;
}) {
  const [values, setValues] = useState(() => initialValues(request));
  const key =
    values.issue?.trim().toUpperCase() ??
    request.worklog?.issueKey ??
    request.key ??
    '';
  // A draft's own issue only: a key being typed isn't looked up per keystroke.
  const details = useIssueDetails(request.draft ? request.draft.issueKey : key);
  const ownIssue = !request.draft || key === request.draft.issueKey;
  const add = useMutation('worklogAdd');
  const edit = useMutation('worklogEdit');
  const remove = useMutation('worklogDelete');
  const accept = useMutation('worklogDraftsAccept');
  const discard = useMutation('worklogDraftsDiscard');
  const [error, setError] = useState<string | undefined>();

  const submit = () => {
    const fields = readWorklogForm(values);
    if ('error' in fields) {
      setError(fields.error);
      return;
    }
    if (request.draft && !isIssueKey(key)) {
      setError('Type the issue’s key, like PAY-12.');
      return;
    }
    onClose();
    if (request.draft)
      void accept.run({ ids: [request.draft.id], change: { key, ...fields } });
    else if (request.worklog)
      void edit.run({ id: request.worklog.id, ...fields });
    else void add.run({ key, ...fields });
  };

  const { draft, worklog } = request;
  let title = `Log time on ${key}`;
  let submitLabel = 'Log time';
  let onDelete: (() => void) | undefined;
  if (draft) {
    title = `Accept draft${isIssueKey(key) ? ` on ${key}` : ''}`;
    submitLabel = 'Accept';
    onDelete = () => {
      onClose();
      void discard.run({ ids: [draft.id] });
    };
  } else if (worklog) {
    title = `Edit worklog on ${key}`;
    submitLabel = 'Save';
    onDelete = () => {
      onClose();
      void remove.run({ id: worklog.id });
    };
  }

  return (
    <LogTimePresenter
      title={title}
      issueTitle={
        (ownIssue ? details.data?.issue.summary : undefined) ??
        request.worklog?.issueSummary ??
        request.draft?.reason
      }
      values={values}
      error={error}
      submitLabel={submitLabel}
      onChange={(change) => {
        setError(undefined);
        setValues((current) => ({ ...current, ...change }));
      }}
      onSubmit={submit}
      deleteLabel={request.draft ? 'Discard' : 'Delete'}
      onDelete={onDelete}
      onCancel={onClose}
    />
  );
}
